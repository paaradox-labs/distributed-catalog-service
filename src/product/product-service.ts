import { paginationLabels } from "../config/pagination";
import productModel from "./product-model";
import {
    Filter,
    PaginateQuery,
    PaginatedProducts,
    Product,
} from "./product-types";

const escapeRegex = (value: string) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class ProductService {
    async createProduct(product: Product) {
        return (await productModel.create(product)) as Product;
    }

    async updateProduct(productId: string, product: Product) {
        return (await productModel.findOneAndUpdate(
            { _id: productId },
            {
                $set: product,
            },
            {
                new: true,
                runValidators: true,
            },
        )) as Product;
    }

    async getProduct(productId: string): Promise<Product | null> {
        return await productModel.findOne({
            _id: productId,
        });
    }

    async getProducts(
        q: string | undefined,
        filters: Filter,
        paginateQuery: PaginateQuery,
    ) {
        const matchQuery: Record<string, unknown> = {
            ...filters,
        };
        if (q) {
            const searchQueryRegexp = new RegExp(escapeRegex(q), "i");
            matchQuery.name = searchQueryRegexp;
        }

        const aggregate = productModel.aggregate([
            {
                $match: matchQuery,
            },
            {
                $lookup: {
                    from: "categories",
                    localField: "categoryId",
                    foreignField: "_id",
                    as: "category",
                    pipeline: [
                        {
                            $project: {
                                _id: 1,
                                name: 1,
                                attributes: 1,
                                priceConfiguration: 1,
                            },
                        },
                    ],
                },
            },
            {
                $unwind: "$category",
            },
        ]);

        const result = await productModel.aggregatePaginate(aggregate, {
            ...paginateQuery,
            customLabels: paginationLabels,
        });
        return result as unknown as PaginatedProducts;
    }
}
