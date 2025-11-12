import express from "express";
import { createServer } from "node:http";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { connectToSocket } from "./controllers/socketManager.js";
import cors from "cors";
import userRoutes from "./routes/users.routes.js";

// load environment variables from backend/.env when present
dotenv.config({ path: new URL('../../.env', import.meta.url).pathname });

const app = express();
const server = createServer(app);
const io = connectToSocket(server);

const PORT = process.env.PORT || 8000;
app.set("port", PORT);
app.use(cors());
app.use(express.json({ limit: "40kb" }));
app.use(express.urlencoded({ limit: "40kb", extended: true }));

// Handle Chrome DevTools request to suppress 404 error
app.get("/.well-known/appspecific/com.chrome.devtools.json", (req, res) => {
    res.status(204).send();
});

app.use("/api/v1/users", userRoutes);

const start = async () => {
    try {
        const atlasFallback = "mongodb+srv://imdigitalashish:imdigitalashish@cluster0.cujabk4.mongodb.net/";
        const mongoUri = process.env.MONGO_URI || atlasFallback;

        const connectionDb = await mongoose.connect(mongoUri, { family: 4 });
        console.log(`MONGO Connected DB Host: ${connectionDb.connection.host}`);

        console.log(`start() called (pid=${process.pid})`);
        if (!server.listening) {
            server.listen(app.get("port"), () => {
                console.log(`LISTENING ON PORT ${app.get("port")}`);
            });
        } else {
            console.log("Server already listening — skipping server.listen()");
        }
    } catch (err) {
        console.error("Failed to start server:", err);
        process.exit(1);
    }
}

start();