import { expressjwt, type GetVerificationKey } from "express-jwt";
import jwksClient from "jwks-rsa";
import { Request } from "express";
import { AuthCookie } from "../types";
import config from "config";

export default expressjwt({
    secret: jwksClient.expressJwtSecret({
        jwksUri: config.get<string>("auth.jwksUri"),
        cache: true,
        rateLimit: true,
    }) as GetVerificationKey,
    algorithms: ["RS256"],
    issuer: "auth-service",
    getToken(req: Request) {
        const authHeader = req.headers.authorization;
        if (typeof authHeader === "string") {
            const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
            const token = match?.[1]?.trim();
            if (token && token !== "undefined") {
                return token;
            }
        }

        const cookies = req.cookies as Partial<AuthCookie> | undefined;
        return cookies?.accessToken || undefined;
    },
});
