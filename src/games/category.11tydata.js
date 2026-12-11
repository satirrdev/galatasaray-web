module.exports = {
  pagination: {
    data: "collections.categories",
    size: 1,
    alias: "category",
  },
  eleventyComputed: {
    permalink: (data) => `/games/${data.category.categorySlug}/`,
  },
};
