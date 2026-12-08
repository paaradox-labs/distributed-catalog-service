import { NextFunction, Request, Response } from "express";
import { validationResult } from "express-validator";
import createHttpError from "http-errors";
import mongoose from "mongoose";
import { Attribute, Category, PriceConfiguration } from "./category-types";
import { CategoryService } from "./category-service";
import { Logger } from "winston";
import { FORBIDDEN_KEYS, isPlainObject } from "../common/utils/validation";

const sanitizePriceConfiguration = (value: unknown): PriceConfiguration => {
    if (!isPlainObject(value)) {
        throw createHttpError(400, "Price configuration must be an object");
    }
    const entries = Object.entries(value);
    if (entries.length === 0 || entries.length > 50) {
        throw createHttpError(400, "Invalid price configuration");
    }
    const result: PriceConfiguration = {};
    for (const [key, entry] of entries) {
        if (
            FORBIDDEN_KEYS.has(key) ||
            key.length > 100 ||
            !isPlainObject(entry)
        ) {
            throw createHttpError(400, "Invalid price configuration");
        }
        const priceType =
            entry.priceType === "base"
                ? "base"
                : entry.priceType === "additional"
                  ? "additional"
                  : null;
        if (!priceType) {
            throw createHttpError(400, "Invalid priceType");
        }
        if (
            !Array.isArray(entry.availableOptions) ||
            entry.availableOptions.length === 0 ||
            entry.availableOptions.length > 100
        ) {
            throw createHttpError(400, "Invalid available options");
        }
        const availableOptions = entry.availableOptions.map((option) => {
            if (
                typeof option !== "string" ||
                !option.trim() ||
                option.length > 100
            ) {
                throw createHttpError(400, "Invalid available options");
            }
            return option.trim();
        });
        result[key] = { priceType, availableOptions };
    }
    return result;
};

const sanitizeAttributes = (value: unknown): Attribute[] => {
    if (!Array.isArray(value) || value.length > 100) {
        throw createHttpError(400, "Invalid attributes");
    }
    return value.map((attribute) => {
        if (!isPlainObject(attribute)) {
            throw createHttpError(400, "Invalid attributes");
        }
        const name = attribute.name;
        const widgetType = attribute.widgetType;
        const defaultValue = attribute.defaultValue;
        if (typeof name !== "string" || !name.trim() || name.length > 100) {
            throw createHttpError(400, "Invalid attribute name");
        }
        if (widgetType !== "switch" && widgetType !== "radio") {
            throw createHttpError(400, "Invalid widget type");
        }
        if (
            typeof defaultValue !== "string" &&
            typeof defaultValue !== "boolean" &&
            typeof defaultValue !== "number"
        ) {
            throw createHttpError(400, "Invalid attribute default value");
        }
        if (
            !Array.isArray(attribute.availableOptions) ||
            attribute.availableOptions.length === 0 ||
            attribute.availableOptions.length > 100
        ) {
            throw createHttpError(400, "Invalid available options");
        }
        const availableOptions = attribute.availableOptions.map((option) => {
            if (
                typeof option !== "string" ||
                !option.trim() ||
                option.length > 100
            ) {
                throw createHttpError(400, "Invalid available options");
            }
            return option.trim();
        });
        return {
            name: name.trim(),
            widgetType: widgetType as Attribute["widgetType"],
            defaultValue,
            availableOptions,
        };
    });
};

export class CategoryController {
    constructor(
        private categoryService: CategoryService,
        private logger: Logger,
    ) {
        this.create = this.create.bind(this);
        this.index = this.index.bind(this);
        this.update = this.update.bind(this);
        this.getOne = this.getOne.bind(this);
    }

    async create(req: Request, res: Response, next: NextFunction) {
        const result = validationResult(req);
        if (!result.isEmpty()) {
            return next(createHttpError(400, result.array()[0].msg as string));
        }

        const body = req.body as Record<string, unknown>;
        if (
            typeof body.name !== "string" ||
            !body.name.trim() ||
            body.name.length > 100
        ) {
            return next(createHttpError(400, "Invalid category name"));
        }
        const priceConfiguration = sanitizePriceConfiguration(
            body.priceConfiguration,
        );
        const attributes = sanitizeAttributes(body.attributes);

        const category = await this.categoryService.create({
            name: body.name.trim(),
            priceConfiguration,
            attributes,
        });
        this.logger.info("Created category", { id: category._id });

        res.json({
            id: category._id,
        });
    }

    async index(req: Request, res: Response) {
        const categories = await this.categoryService.getAll();
        this.logger.info("Getting categories complete list");
        res.json(categories);
    }

    async getOne(req: Request, res: Response, next: NextFunction) {
        const { categoryId } = req.params;
        if (
            typeof categoryId !== "string" ||
            !mongoose.Types.ObjectId.isValid(categoryId)
        ) {
            return next(createHttpError(400, "Invalid category ID"));
        }
        const category = await this.categoryService.getOne(categoryId);
        if (!category) {
            return next(createHttpError(404, "Category not found"));
        }
        this.logger.info("Getting category", { id: category._id });
        res.json(category);
    }

    async update(req: Request, res: Response, next: NextFunction) {
        const result = validationResult(req);
        if (!result.isEmpty()) {
            return next(createHttpError(400, result.array()[0].msg as string));
        }

        const categoryId = req.params.id;
        if (
            typeof categoryId !== "string" ||
            !mongoose.Types.ObjectId.isValid(categoryId)
        ) {
            return next(createHttpError(400, "Invalid category ID"));
        }
        const body = req.body as Record<string, unknown>;
        const updateData: Partial<Category> = {};
        if (body.name !== undefined) {
            if (
                typeof body.name !== "string" ||
                !body.name.trim() ||
                body.name.length > 100
            ) {
                return next(createHttpError(400, "Invalid category name"));
            }
            updateData.name = body.name.trim();
        }

        const existingCategory = await this.categoryService.getOne(categoryId);
        if (!existingCategory) {
            return next(createHttpError(404, "Category not found"));
        }

        if (body.priceConfiguration !== undefined) {
            const sanitizedUpdate = sanitizePriceConfiguration(
                body.priceConfiguration,
            );
            const existingConfig =
                existingCategory.priceConfiguration instanceof Map
                    ? Object.fromEntries(existingCategory.priceConfiguration)
                    : existingCategory.priceConfiguration;
            const mergedConfig: PriceConfiguration = {
                ...existingConfig,
                ...sanitizedUpdate,
            };
            for (const key of Object.keys(mergedConfig)) {
                if (FORBIDDEN_KEYS.has(key)) delete mergedConfig[key];
            }
            updateData.priceConfiguration = mergedConfig;
        }
        if (body.attributes !== undefined) {
            updateData.attributes = sanitizeAttributes(
                body.attributes,
            ) as Category["attributes"];
        }
        if (Object.keys(updateData).length === 0) {
            return next(
                createHttpError(
                    400,
                    "At least one field must be provided for update",
                ),
            );
        }

        const updatedCategory = await this.categoryService.update(
            categoryId,
            updateData,
        );

        this.logger.info("Updated category", { id: categoryId });

        res.json({
            id: updatedCategory?._id,
        });
    }
}
