require("dotenv").config({ path: require("path").join(__dirname, ".env") });

const path = require("path");
const express = require("express");
const cors = require("cors");

const authRoutes = require("./authRoutes");
const apiRoutes = require("./apiRoutes");

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api", apiRoutes);

// Unknown API routes return JSON instead of HTML
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found." });
});

// Serve the frontend
app.use(express.static(path.join(__dirname, "..", "frontend")));

// Central error handler (e.g. invalid JSON bodies)
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  let message = "Something went wrong on the server.";
  if (err.type === "entity.parse.failed") message = "Invalid JSON in request body.";
  else if (status < 500) message = err.message;
  res.status(status).json({ error: message });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`LocShare running at http://localhost:${PORT}`);
});
