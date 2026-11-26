module.exports = {
  apps: [
    {
      name: "remotion-studio-mcp",
      script: "src/server.js",
      cwd: "/path/to/remotion-suite/mcp-server",
      watch: ["src"],
      ignore_watch: ["node_modules", "*.log"],
      watch_delay: 800,
      max_restarts: 10,
      restart_delay: 1500,
      env: {
        NODE_ENV: "production",
        PORT: "3333",
        HOST: "0.0.0.0",
      },
    },
  ],
};
