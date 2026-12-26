// 刚发布的资源：回到分享页时，它的卡片到位以后亮一下，只亮一次（motion 相关样式在 pages.css 的 .v4-tile-fresh）。
let ids = new Set<string>();
export const markFresh = (list: string[]) => { ids = new Set(list); };
export const isFresh = (id: string) => ids.has(id);
export const seenFresh = (id: string) => { ids.delete(id); };
