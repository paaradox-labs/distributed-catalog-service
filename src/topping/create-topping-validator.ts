import { body } from "express-validator";

export default [
    body("name")
        .exists()
        .withMessage("Topping name is required")
        .isString()
        .withMessage("Topping name should be a string")
        .trim()
        .notEmpty()
        .withMessage("Topping name is required")
        .isLength({ max: 100 })
        .withMessage("Topping name is too long"),
    body("price")
        .exists()
        .withMessage("Price is required")
        .custom((value) => {
            const numeric = Number(value);
            if (
                !Number.isFinite(numeric) ||
                numeric < 0 ||
                numeric > 100_000_000
            ) {
                throw new Error("Invalid topping price");
            }
            return true;
        }),
    body("image").custom((_value, { req }) => {
        const files = (req as unknown as { files?: Record<string, unknown> })
            .files;
        if (!files || !files.image)
            throw new Error("Topping image is required");
        return true;
    }),
    body("tenantId")
        .exists()
        .withMessage("Tenant Id is required")
        .custom((value) => {
            const raw = String(value);
            if (!/^\d{1,15}$/.test(raw) || Number(raw) < 1) {
                throw new Error("Invalid tenantId");
            }
            return true;
        }),
];
