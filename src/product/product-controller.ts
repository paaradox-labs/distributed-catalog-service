import { Response, NextFunction } from "express";
import { Request } from "express-jwt";
import { validationResult } from "express-validator";
import createHttpError from "http-errors";
import { ProductService } from "./product-service";
import { Filter, Product, ProductEvents } from "./product-types";
import { FileStorage } from "../common/types/storage";
import { v4 as uuidv4 } from "uuid";
import { AuthRequest } from "../common/types";
import mongoose from "mongoose";
import { Logger } from "winston";
import { Roles } from "../common/constants";
import { MessageProducerBroker } from "../common/types/broker";
import { mapToObject } from "../utils";
import {
    FORBIDDEN_KEYS,
    isPlainObject,
    parseBooleanField,
    parseJsonField,
    parsePositiveInt,
    parseTenantId,
    validateImageFile,
} from "../common/utils/validation";

const validatePriceConfiguration = (value: unknown) => {
    const raw = parseJsonField(value, "priceConfiguration");
    if (!isPlainObject(raw)) {
        throw createHttpError(400, "Invalid priceConfiguration");
    }
    const entries = Object.entries(raw);
    if (entries.length === 0 || entries.length > 50) {
        throw createHttpError(400, "Invalid priceConfiguration");
    }
    const result: Record<
        string,
        {
            priceType: "base" | "additional";
            availableOptions: Record<string, number>;
        }
    > = {};
    for (const [key, entry] of entries) {
        if (
            FORBIDDEN_KEYS.has(key) ||
            key.length > 100 ||
            !isPlainObject(entry)
        ) {
            throw createHttpError(400, "Invalid priceConfiguration");
        }
        const priceType =
            entry.priceType === "base"
                ? "base"
                : entry.priceType === "additional" ||
                    entry.priceType === "aditional"
                  ? "additional"
                  : null;
        if (!priceType) {
            throw createHttpError(400, "Invalid priceType");
        }
        if (!isPlainObject(entry.availableOptions)) {
            throw createHttpError(400, "Invalid availableOptions");
        }
        const optionEntries = Object.entries(entry.availableOptions);
        if (optionEntries.length === 0 || optionEntries.length > 100) {
            throw createHttpError(400, "Invalid availableOptions");
        }
        const availableOptions: Record<string, number> = {};
        for (const [optionKey, optionPrice] of optionEntries) {
            if (FORBIDDEN_KEYS.has(optionKey) || optionKey.length > 100) {
                throw createHttpError(400, "Invalid availableOptions");
            }
            if (
                typeof optionPrice !== "number" ||
                !Number.isFinite(optionPrice) ||
                optionPrice < 0 ||
                optionPrice > 100_000_000
            ) {
                throw createHttpError(400, "Invalid price option");
            }
            availableOptions[optionKey] = optionPrice;
        }
        result[key] = { priceType, availableOptions };
    }
    return result;
};

const validateAttributes = (value: unknown) => {
    const raw = parseJsonField(value, "attributes");
    if (!Array.isArray(raw) || raw.length > 100) {
        throw createHttpError(400, "Invalid attributes");
    }
    return raw.map((attribute) => {
        if (!isPlainObject(attribute)) {
            throw createHttpError(400, "Invalid attributes");
        }
        const name = attribute.name;
        const attrValue = attribute.value;
        if (typeof name !== "string") {
            throw createHttpError(400, "Invalid attribute name");
        }
        const trimmedName = name.trim();
        if (!trimmedName || trimmedName.length > 100) {
            throw createHttpError(400, "Invalid attribute name");
        }
        if (typeof attrValue === "boolean") {
            return { name: trimmedName, value: attrValue };
        }
        if (typeof attrValue === "string") {
            if (attrValue.length > 500) {
                throw createHttpError(400, "Invalid attribute value");
            }
            return { name: trimmedName, value: attrValue };
        }
        if (typeof attrValue === "number" && Number.isFinite(attrValue)) {
            return { name: trimmedName, value: attrValue };
        }
        throw createHttpError(400, "Invalid attribute value");
    });
};

export class ProductController {
    constructor(
        private productService: ProductService,
        private storage: FileStorage,
        private logger: Logger,
        private broker: MessageProducerBroker,
    ) {}

    create = async (req: Request, res: Response, next: NextFunction) => {
        const auth = (req as AuthRequest).auth;
        const role = auth.role;
        const result = validationResult(req);
        if (!result.isEmpty()) {
            return next(createHttpError(400, result.array()[0].msg as string));
        }

        const tenant = auth.tenant;
        const requestedTenantId = parseTenantId(
            (req.body as Record<string, unknown>).tenantId,
        );
        let tenantId: string;
        if (role === Roles.ADMIN) {
            tenantId = requestedTenantId;
        } else {
            if (!tenant) {
                return next(createHttpError(403, "Forbidden"));
            }
            const ownTenant = parseTenantId(tenant);
            if (ownTenant !== requestedTenantId) {
                return next(createHttpError(403, "Forbidden"));
            }
            tenantId = ownTenant;
        }

        const image = validateImageFile(
            (req.files as Record<string, unknown> | undefined)?.image,
        );
        const imageName = uuidv4();

        const body = req.body as Record<string, unknown>;
        const priceConfiguration = validatePriceConfiguration(
            body.priceConfiguration,
        );
        const attributes = validateAttributes(body.attributes);

        await this.storage.upload({
            filename: imageName,
            fileData: image.data,
        });

        const product = {
            name: String(body.name).trim(),
            description: String(body.description).trim(),
            priceConfiguration,
            attributes,
            tenantId,
            categoryId: body.categoryId,
            isPublish: parseBooleanField(body.isPublish, false),
            image: imageName,
        };
        let newProduct: Product;
        try {
            newProduct = await this.productService.createProduct(
                product as Product,
            );
        } catch (err) {
            await this.storage.delete(imageName).catch(() => undefined);
            throw err;
        }

        try {
            await this.broker.sendMessage(
                "product",
                JSON.stringify({
                    event_type: ProductEvents.PRODUCT_CREATE,
                    data: {
                        id: newProduct._id,
                        priceConfiguration: mapToObject(
                            newProduct.priceConfiguration as unknown as Map<
                                string,
                                unknown
                            >,
                        ),
                    },
                }),
            );
        } catch (err) {
            this.logger.error("Failed to publish product cache update", {
                productId: newProduct._id,
                error: err instanceof Error ? err.message : String(err),
            });
        }

        res.json({
            id: newProduct._id,
        });
    };

    update = async (req: Request, res: Response, next: NextFunction) => {
        const auth = (req as AuthRequest).auth;
        const role = auth.role;
        const result = validationResult(req);
        if (!result.isEmpty()) {
            return next(createHttpError(400, result.array()[0].msg as string));
        }

        const { productId: rawProductId } = req.params;
        if (
            typeof rawProductId !== "string" ||
            !mongoose.Types.ObjectId.isValid(rawProductId)
        ) {
            return next(createHttpError(400, "Invalid product id"));
        }
        const productId = rawProductId;
        const product = await this.productService.getProduct(productId);
        if (!product) {
            return next(createHttpError(400, "Product not found"));
        }

        const tenant = auth.tenant;
        if (role !== Roles.ADMIN) {
            if (!tenant || String(product.tenantId) !== String(tenant)) {
                return next(createHttpError(403, "Forbidden"));
            }
        }

        const body = req.body as Record<string, unknown>;
        let tenantId = String(product.tenantId);
        if (role === Roles.ADMIN) {
            if (body.tenantId !== undefined) {
                tenantId = parseTenantId(body.tenantId);
            }
        } else {
            const ownTenant = parseTenantId(tenant);
            if (
                body.tenantId !== undefined &&
                parseTenantId(body.tenantId) !== ownTenant
            ) {
                return next(createHttpError(403, "Forbidden"));
            }
            tenantId = ownTenant;
        }

        const priceConfiguration = validatePriceConfiguration(
            body.priceConfiguration,
        );
        const attributes = validateAttributes(body.attributes);

        let imageName: string | undefined;
        if ((req.files as Record<string, unknown> | undefined)?.image) {
            const image = validateImageFile(
                (req.files as Record<string, unknown>).image,
            );
            imageName = uuidv4();
            await this.storage.upload({
                filename: imageName,
                fileData: image.data,
            });
        }

        const productToUpdate = {
            name: String(body.name).trim(),
            description: String(body.description).trim(),
            priceConfiguration,
            attributes,
            tenantId,
            categoryId: body.categoryId,
            isPublish: parseBooleanField(
                body.isPublish,
                Boolean(product.isPublish),
            ),
            image: imageName ? imageName : product.image,
        };

        let updatedProduct: Product;
        try {
            updatedProduct = await this.productService.updateProduct(
                productId,
                productToUpdate as Product,
            );
            if (!updatedProduct) {
                if (imageName) {
                    await this.storage.delete(imageName).catch(() => undefined);
                }
                return next(createHttpError(404, "Product not found"));
            }
        } catch (err) {
            if (imageName) {
                await this.storage.delete(imageName).catch(() => undefined);
            }
            throw err;
        }

        if (imageName && product.image) {
            await this.storage.delete(product.image).catch((err) => {
                this.logger.warn("Failed to delete old product image", {
                    error: err instanceof Error ? err.message : String(err),
                });
            });
        }

        try {
            await this.broker.sendMessage(
                "product",
                JSON.stringify({
                    event_type: ProductEvents.PRODUCT_UPDATE,
                    data: {
                        id: updatedProduct._id,
                        priceConfiguration: mapToObject(
                            updatedProduct.priceConfiguration as unknown as Map<
                                string,
                                unknown
                            >,
                        ),
                    },
                }),
            );
        } catch (err) {
            this.logger.error("Failed to publish product cache update", {
                productId: updatedProduct._id,
                error: err instanceof Error ? err.message : String(err),
            });
        }

        res.json({
            id: productId,
        });
    };

    index = async (req: Request, res: Response) => {
        const rawQuery = req.query as Record<string, unknown>;
        const auth = (req as Request & { auth?: AuthRequest["auth"] }).auth;
        const isPrivileged =
            auth && (auth.role === Roles.ADMIN || auth.role === Roles.MANAGER);

        const filters: Filter = {};

        if (isPrivileged) {
            if (auth.role === Roles.MANAGER) {
                if (!auth.tenant) {
                    throw createHttpError(403, "Forbidden");
                }
                filters.tenantId = parseTenantId(auth.tenant);
            } else if (rawQuery.tenantId !== undefined) {
                filters.tenantId = parseTenantId(rawQuery.tenantId);
            }

            if (rawQuery.isPublish === "true") {
                filters.isPublish = true;
            } else if (rawQuery.isPublish === "false") {
                filters.isPublish = false;
            }
        } else {
            // Public storefront requests must never expose draft products.
            filters.isPublish = true;
            if (rawQuery.tenantId !== undefined) {
                filters.tenantId = parseTenantId(rawQuery.tenantId);
            }
        }

        if (rawQuery.categoryId !== undefined) {
            if (
                typeof rawQuery.categoryId !== "string" ||
                !mongoose.Types.ObjectId.isValid(rawQuery.categoryId)
            ) {
                throw createHttpError(400, "Invalid categoryId");
            }
            filters.categoryId = new mongoose.Types.ObjectId(
                rawQuery.categoryId,
            );
        }

        if (rawQuery.q !== undefined && typeof rawQuery.q !== "string") {
            throw createHttpError(400, "Invalid search query");
        }
        const q =
            typeof rawQuery.q === "string"
                ? rawQuery.q.trim().slice(0, 100)
                : undefined;

        const page = parsePositiveInt(rawQuery.page, "page", 1, 100000);
        const limit = parsePositiveInt(rawQuery.limit, "limit", 10, 100);

        const products = await this.productService.getProducts(q, filters, {
            page,
            limit,
        });
        this.logger.info("Fetched products", { count: products.data.length });

        const finalProducts = (products.data as Product[]).map(
            (product: Product) => {
                return {
                    ...product,
                    image: this.storage.getObjectUri(product.image),
                };
            },
        );

        res.json({
            data: finalProducts,
            total: products.total,
            pageSize: products.pageSize ?? products.limit ?? limit,
            currentPage: products.currentPage ?? products.page ?? page,
        });
    };
}
