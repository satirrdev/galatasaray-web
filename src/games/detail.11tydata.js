module.exports = {
  pagination: {
    data: "modList",
    size: 1,
    alias: "mod",
  },
  eleventyComputed: {
    permalink: (data) => `/games/${data.mod.slug}/`,
  },
};
