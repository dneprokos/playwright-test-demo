import http from "http";
import { randomUUID } from "crypto";
import { AddressInfo } from "net";

export type StubRole = "admin" | "member";

export interface StubUser {
    username: string;
    password: string;
    role: StubRole;
}

export interface MoviesApiStubServer {
    /** Base URL in the same shape as MOVIES_API_BASE_URL, e.g. http://127.0.0.1:53211/api */
    baseUrl: string;
    close(): Promise<void>;
}

/**
 * Minimal in-process fake of the node-rest-services Movies API
 * (https://github.com/dneprokos/node-rest-services), covering the endpoints the framework uses
 * with the same status codes as the real middleware:
 *
 * - `POST /api/authorization?username=&password=` → 200 `{ accessToken }` for known users, otherwise 404
 * - every `/api/genres` route: 401 without a Bearer token, 403 with an unknown token
 * - `GET  /api/genres/:id` → 404 for unknown id, otherwise 200 `{ id, name }`
 * - `POST /api/genres` → 403 unless the user is an admin, 400 if `name` is shorter than 3, otherwise 201
 *
 * It verifies the *test framework* (auth flow, role wiring, headers, context lifecycle), not the
 * real backend's business rules. Backend correctness needs the real service.
 */
export async function startMoviesApiStub(users: StubUser[]): Promise<MoviesApiStubServer> {
    const sessions = new Map<string, StubUser>();
    const genres = [
        { id: 1, name: "Action" },
        { id: 2, name: "Comedy" },
        { id: 3, name: "Drama" },
    ];

    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url ?? "/", "http://stub");
        const send = (status: number, body: unknown) => {
            res.writeHead(status, { "content-type": "application/json" });
            res.end(JSON.stringify(body));
        };

        if (req.method === "POST" && url.pathname === "/api/authorization") {
            const username = url.searchParams.get("username");
            const password = url.searchParams.get("password");
            const user = users.find((u) => u.username === username && u.password === password);
            if (!user) return send(404, { message: "Invalid credentials." });

            const token = randomUUID();
            sessions.set(token, user);
            return send(200, { accessToken: token });
        }

        if (!url.pathname.startsWith("/api/genres")) return send(404, { message: "Route not found" });

        const authorization = req.headers.authorization;
        if (!authorization) return send(401, { message: "Unauthorized" });
        const user = sessions.get(authorization.replace(/^Bearer /, ""));
        if (!user) return send(403, { message: "Forbidden" });

        const genreMatch = /^\/api\/genres\/(\d+)$/.exec(url.pathname);
        if (req.method === "GET" && genreMatch) {
            const genre = genres.find((g) => g.id === Number(genreMatch[1]));
            return genre ? send(200, genre) : send(404, { message: "Genre not found" });
        }

        if (req.method === "POST" && url.pathname === "/api/genres") {
            if (user.role !== "admin") return send(403, { message: "Your user role cannot perform this operation" });
            let body: { name?: unknown };
            try {
                const chunks: Buffer[] = [];
                for await (const chunk of req) chunks.push(chunk as Buffer);
                body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
            } catch {
                return send(400, { message: "Body must be JSON" });
            }
            if (typeof body.name !== "string" || body.name.length < 3) {
                return send(400, { message: '"name" length must be at least 3 characters long' });
            }
            const genre = { id: Math.max(...genres.map((g) => g.id)) + 1, name: body.name };
            genres.push(genre);
            return send(201, genre);
        }

        send(404, { message: "Route not found" });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    return {
        baseUrl: `http://127.0.0.1:${port}/api`,
        close: () =>
            new Promise<void>((resolve, reject) => {
                server.closeAllConnections();
                server.close((err) => (err ? reject(err) : resolve()));
            }),
    };
}
