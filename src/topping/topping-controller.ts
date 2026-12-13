import { NextFunction, Response, Request } from "express";
import { v4 as uuidv4 } from "uuid";
import { validationResult } from "express-validator";
import createHttpError from "http-errors";
import { FileStorage } from "../common/types/storage";
import { ToppingService } from "./topping-service";
import { CreataeRequestBody, Topping, ToppingEvents } from "./topping-types";
import { MessageProducerBroker } from "../common/types/broker";
import { AuthRequest } from "../common/types";
import { Roles } from "../common/constants";
import { parseTenantId, validateImageFile } from "../common/utils/validation";

export class ToppingController {
    constructor(
        private storage: FileStorage,
        private toppingService: ToppingService,
        private broker: MessageProducerBroker,
    ) {}

    create = async (
        req: Request<object, object, CreataeRequestBody>,
        res: Response,
        next: NextFunction,
    ) => {
        try {
            const result = validationResult(req);
            if (!result.isEmpty()) {
                return next(
                    createHttpError(400, result.array()[0].msg as string),
                );
            }

            const auth = (req as unknown as AuthRequest).auth;
            const role = auth.role;
            const requestedTenantId = parseTenantId(req.body.tenantId);
            let tenantId: string;
            if (role === Roles.ADMIN) {
                tenantId = requestedTenantId;
            } else {
                if (!auth.tenant) {
                    return next(createHttpError(403, "Forbidden"));
                }
                const ownTenant = parseTenantId(auth.tenant);
                if (ownTenant !== requestedTenantId) {
                    return next(createHttpError(403, "Forbidden"));
                }
                tenantId = ownTenant;
            }

            const image = validateImageFile(
                (req.files as Record<string, unknown> | undefined)?.image,
            );
            const fileUuid = uuidv4();

            await this.storage.upload({
                filename: fileUuid,
                fileData: image.data,
            });

            const name = String(req.body.name).trim();
            const price = Number(req.body.price);
            if (
                !name ||
                name.length > 100 ||
                !Number.isFinite(price) ||
                price < 0
            ) {
                await this.storage.delete(fileUuid).catch(() => undefined);
                return next(createHttpError(400, "Invalid topping data"));
            }

            let savedTopping: Topping;
            try {
                savedTopping = await this.toppingService.create({
                    name,
                    price,
                    image: fileUuid,
                    tenantId,
                } as Topping);
            } catch (err) {
                await this.storage.delete(fileUuid).catch(() => undefined);
                throw err;
            }

            try {
                await this.broker.sendMessage(
                    "topping",
                    JSON.stringify({
                        event_type: ToppingEvents.TOPPING_CREATE,
                        data: {
                            id: savedTopping._id,
                            price: savedTopping.price,
                            tenantId: savedTopping.tenantId,
                        },
                    }),
                );
            } catch (err) {
                console.error(
                    "Failed to publish topping cache update",
                    err instanceof Error ? err.message : String(err),
                );
            }

            res.json({ id: savedTopping._id });
        } catch (err) {
            return next(err);
        }
    };

    get = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const rawTenantId = req.query.tenantId;
            if (
                typeof rawTenantId !== "string" ||
                !/^\d{1,15}$/.test(rawTenantId)
            ) {
                return res.json([]);
            }
            let tenantId: string;
            try {
                tenantId = parseTenantId(rawTenantId);
            } catch {
                return res.json([]);
            }
            const toppings = await this.toppingService.getAll(tenantId);

            const readyToppings = toppings.map((topping) => {
                return {
                    id: String(topping._id),
                    name: topping.name,
                    price: topping.price,
                    tenantId: topping.tenantId,
                    image: this.storage.getObjectUri(topping.image),
                };
            });
            res.json(readyToppings);
        } catch (err) {
            return next(err);
        }
    };
}
