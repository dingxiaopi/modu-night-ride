// The delivery business: kinds of order, the rider's reputation and what money buys.

export type OrderKind = 'plain' | 'rush' | 'soup' | 'far' | 'cake' | 'batch';
/** `time` and `pay` scale the ordinary allowance and fee; `lo`..`hi` is the driving distance in metres. */
export const KINDS: Record<OrderKind, { label: string; color: string; time: number; pay: number; lo: number; hi: number; foods: string[] }> = {
  plain: { label: '普通', color: '#c9d2e0', time: 1, pay: 1, lo: 450, hi: 1500, foods: ['生煎馒头', '葱油拌面', '排骨年糕', '粢饭团', '鲜肉月饼', '白斩鸡', '葱油饼'] },
  rush: { label: '加急', color: '#ff7a5c', time: 0.72, pay: 1.7, lo: 450, hi: 1300, foods: ['小笼包', '锅贴', '夜宵烧烤', '小龙虾', '感冒药'] },
  soup: { label: '汤水', color: '#6fd0ff', time: 1.12, pay: 1.45, lo: 400, hi: 1300, foods: ['蟹粉豆腐', '小馄饨', '腌笃鲜', '牛肉粉丝汤', '罗宋汤', '珍珠奶茶'] },
  far: { label: '远程', color: '#ffc21a', time: 1, pay: 1.35, lo: 1900, hi: 4600, foods: ['整只烤鸭', '八宝饭礼盒', '一桌本帮菜'] },
  cake: { label: '易碎', color: '#ffa3cc', time: 1.2, pay: 1.65, lo: 480, hi: 1250, foods: ['生日蛋糕'] },
  batch: { label: '拼单', color: '#8be8c8', time: 1.14, pay: 1.6, lo: 300, hi: 720, foods: ['三份夜宵'] },
};
export const isSoupy = (k: OrderKind) => k === 'soup' || k === 'cake';

export interface Offer { route?: number[]; story?: string; kind: OrderKind; food: string; node: number; street: string; drop: number; dropStreet: string; length: number; limit: number; pay: number }
const any = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
export const pickFood = (k: OrderKind) => any(KINDS[k].foods);
export const terms = (kind: OrderKind, metres: number) => ({ limit: Math.round((25 + metres / 8.5) * KINDS[kind].time), pay: Math.round((20 + metres / 12) * KINDS[kind].pay) });

// ---- workshop
export type Part = 'motor' | 'tyres' | 'box' | 'phone';
export const PARTS: Record<Part, { label: string; what: string; cost: number[] }> = {
  motor: { label: '电机', what: '加速更猛，极速更高', cost: [300, 800, 1800] },
  tyres: { label: '轮胎', what: '转弯更灵活，刹车更短', cost: [200, 600, 1400] },
  box: { label: '保温箱', what: '汤水更不容易洒', cost: [200, 500, 1200] },
  phone: { label: '接单手机', what: '每单多赚一成', cost: [400, 1000, 2200] },
};
export type Parts = Record<Part, number>;
export const partsFrom = (v: unknown): Parts => {
  const s = (v ?? {}) as Partial<Parts>, ok = (k: Part) => (Number.isInteger(s[k]) ? Math.min(PARTS[k].cost.length, Math.max(0, s[k]!)) : 0);
  return { motor: ok('motor'), tyres: ok('tyres'), box: ok('box'), phone: ok('phone') };
};

/** Reputation drifts towards the latest review, 1..5 stars. */
export const review = (rating: number, stars: number) => Math.min(5, Math.max(1, rating * 0.88 + stars * 0.12));
/** What customers pay on top of, or short of, the listed fee. */
export const goodwill = (rating: number) => 0.55 + rating * 0.1;

/** What the customer writes afterwards. */
const REVIEWS = {
  quick: ['太快了，我筷子还没拿出来！', '骑手小哥神速，给五星', '还烫嘴呢，赞', '刚下单没多久就到了，厉害'],
  good: ['准时送到，谢谢师傅', '包装完好，辛苦了', '夜里还在跑，注意安全', '下次还点这家'],
  close: ['差点就超时了，下次早点呀', '等得有点饿，不过还行', '踩着点到的，心跳加速'],
  spilt: ['汤怎么只剩半碗了……', '袋子里全是汤，扣你一星', '面都坨了，汤也洒了'],
  rain: ['下这么大雨还送来，太不容易了', '师傅快擦擦，别感冒了', '雨天辛苦，小费收好'],
  far: ['从江对面送过来的？佩服', '跨江也能准时，专业'],
};
/** `left` is the share of the time still on the clock, `whole` the share of the food still in the box. */
export function comment(left: number, whole: number, wet: boolean, far: boolean) {
  return any(whole < 0.6 ? REVIEWS.spilt : left < 0.12 ? REVIEWS.close : wet && Math.random() < 0.6 ? REVIEWS.rain : far && Math.random() < 0.6 ? REVIEWS.far : left > 0.42 ? REVIEWS.quick : REVIEWS.good);
}
