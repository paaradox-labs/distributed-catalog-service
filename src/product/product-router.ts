import express from "express";
import { asyncWrapper } from "../common/utils/wrapper";
import authenticate from "../common/middlewares/authenticate";
import optionalAuthenticate from "../common/middlewares/optionalAuthenticate";
import { canAccess } from "../common/middlewares/canAccess";
import { Roles } from "../common/constants";
import { ProductController } from "./product-controller";
import createProductValidator from "./create-product-validator";
import { ProductService } from "./product-service";
import fileupload from "express-fileupload";
import { S3Storage } from "../common/services/S3Storage";
import createHttpError from "http-errors";
import updateProductValidator from "./update-product-validator";
import logger from "../config/logger";
import { createMessageProducerBroker } from "../common/factories/brokerFactory";

const router = express.Router();

const productService = new ProductService();
const s3Storage = new S3Storage();
const broker = createMessageProducerBroker();
const productController = new ProductController(
    productService,
    s3Storage,
    logger,
    broker,
);

const uploadConfig = {
    limits: {
        fileSize: 500 * 1024,
        files: 1,
        fields: 30,
        fieldSize: 300 * 1024,
    },
    abortOnLimit: true,
    limitHandler: (
        req: express.Request,
        res: express.Response,
        next: express.NextFunction,
    ) => {
        const error = createHttpError(400, "Upload exceeds the allowed limits");
        next(error);
    },
};

router.post(
    "/",
    authenticate,
    canAccess([Roles.ADMIN, Roles.MANAGER]),
    fileupload(uploadConfig),
    createProductValidator,
    asyncWrapper(productController.create),
);

router.put(
    "/:productId",
    authenticate,
    canAccess([Roles.ADMIN, Roles.MANAGER]),
    fileupload(uploadConfig),
    updateProductValidator,
    asyncWrapper(productController.update),
);

router.get("/", optionalAuthenticate, asyncWrapper(productController.index));

export default router;
