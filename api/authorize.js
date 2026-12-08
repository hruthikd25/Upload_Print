// OWNER ONLY. Visit /api/authorize?key=YOUR_ADMIN_KEY once to link the printer.
const { redis, AUTH_URL } = require("./_epson");

module.exports = async (req, res) => {
  if (!process.env.ADMIN_KEY || req.query.key !== process.env.ADMIN_KEY) {
    return res.status(401).send("Unauthorized");
  }
  // Allow the callback for the next 10 minutes only.
  await redis.set("epson:authorizing", "1", { ex: 600 });

  const url =
    `${AUTH_URL}/authorize?response_type=code` +
    `&client_id=${encodeURIComponent(process.env.EPSON_CLIENT_ID)}` +
    `&redirect_uri=${encodeURIComponent(process.env.REDIRECT_URI)}` +
    `&scope=device`;
  res.redirect(302, url);
};
