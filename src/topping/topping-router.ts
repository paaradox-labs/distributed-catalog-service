import express from "express";
import fileUpload from "express-fileupload";
import { asyncWrapper } from "../common/utils/wrapper";
import authenticate from "../common/middlewares/authenticate";
import { canAccess } from "../common/middlewares/canAccess";
import { Roles } from "../common/constants";
import { S3Storage } from "../common/services/S3Storage";
import createHttpError from "http-errors";
import createToppingValidator from "./create-topping-validator";
import { ToppingService } from "./topping-service";
import { ToppingController } from "./topping-controller";
import { createMessageProducerBroker } from "../common/factories/brokerFactory";

const router = express.Router();

const toppingService = new ToppingService();
const broker = createMessageProducerBroker();
const toppingController = new ToppingController(
    new S3Storage(),
    toppingService,
    broker,
);

const uploadConfig = {
    limits: {
        fileSize: 500 * 1024,
        files: 1,
        fields: 10,
        fieldSize: 32 * 1024,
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
    fileUpload(uploadConfig),
    createToppingValidator,
    asyncWrapper(toppingController.create),
);

router.get("/", asyncWrapper(toppingController.get));

export default router;
