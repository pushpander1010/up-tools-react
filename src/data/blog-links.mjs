// Shared related-blog selection for the React page and static prerender.
// Keeps links topical instead of always linking the newest three posts.
export function relatedBlogs(current, blogs, limit = 3) {
  const tags = new Set([...(current.tags || []), ...(current.keywords || [])].map(x => String(x).toLowerCase()))
  return blogs
    .filter(b => b.slug !== current.slug)
    .map(b => {
      const otherTags = new Set([...(b.tags || []), ...(b.keywords || [])].map(x => String(x).toLowerCase()))
      const shared = [...tags].filter(x => otherTags.has(x)).length
      const score = (b.category === current.category ? 5 : 0) + shared * 3
      return { blog: b, score }
    })
    .sort((a, b) => (b.score - a.score) || a.blog.title.localeCompare(b.blog.title))
    .slice(0, limit)
    .map(x => x.blog)
}
