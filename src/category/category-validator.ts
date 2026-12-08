import { body } from "express-validator";

export default [
    body("name")
        .exists()
        .withMessage("Category name is required")
        .isString()
        .withMessage("Category name should be a string")
        .trim()
        .notEmpty()
        .withMessage("Category name cannot be empty")
        .isLength({ max: 100 })
        .withMessage("Category name is too long"),

    body("priceConfiguration")
        .exists()
        .withMessage("Price Configuration is required"),
    body("priceConfiguration.*.priceType")
        .exists()
        .withMessage("Price type is required")
        .custom((value: "base" | "additional") => {
            const validKeys = ["base", "additional"];
            if (!validKeys.includes(value)) {
                throw new Error(
                    `${value} is invalid attribute for priceType field. Possible values are: [${validKeys.join(",")}]`,
                );
            }
            return true;
        }),
    body("priceConfiguration.*.availableOptions")
        .exists()
        .withMessage("Available options are required")
        .isArray()
        .withMessage("Available options should be an array"),
    body("attributes").exists().withMessage("Attributes field is required"),
];
