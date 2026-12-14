import 'server-only';
import { z } from 'zod';
import { RegistryInputError, toolDefinitionListSchema, type ToolDefinition } from './registry-types';
import { readJson, updateJson } from './store';
import { listRecords } from './repository';
import { businessDate } from './business-time';

const productQuerySchema = z.object({
  query: z.string().trim().optional(),
  category: z.string().trim().optional(),
  flavor: z.string().trim().optional(),
  tag: z.string().trim().optional(),
  maxPrice: z.number().nonnegative().optional(),
  limit: z.number().int().min(1).max(20).default(10),
});
const activityQuerySchema = z.object({
  productId: z.string().optional(),
  date: z.iso.date().optional(),
  activeOnly: z.boolean().default(true),
});
const couponQuerySchema = z.object({
  productId: z.string().optional(),
  orderAmount: z.number().nonnegative().optional(),
  userId: z.string().optional(),
});
const priceSchema = z.object({
  items: z.array(z.object({ productId: z.string(), quantity: z.number().int().positive() })).min(1),
  userId: z.string().optional(),
  activityId: z.string().optional(),
  couponId: z.string().optional(),
});
const orderQuerySchema = z.object({ orderNo: z.string().trim().optional(), userId: z.string().trim().optional() });
const logisticsQuerySchema = z.object({ orderNo: z.string().trim().optional(), trackingNo: z.string().trim().optional() });

const toolInputSchemas = {
  query_products: productQuerySchema,
  query_activities: activityQuerySchema,
  query_coupons: couponQuerySchema,
  calculate_price: priceSchema,
  query_orders: orderQuerySchema,
  query_logistics: logisticsQuerySchema,
} as const;

export async function getTools(): Promise<ToolDefinition[]> {
  return readJson('tools.json', toolDefinitionListSchema);
}

export async function getEnabledTools(): Promise<ToolDefinition[]> {
  return (await getTools()).filter(tool => tool.enabled);
}

export async function getTool(id: string): Promise<ToolDefinition | null> {
  return (await getTools()).find(tool => tool.id === id) ?? null;
}

export async function setToolEnabled(id: string, enabled: boolean): Promise<ToolDefinition> {
  const current = await getTool(id);
  if (!current) throw new RegistryInputError('Tool 不存在');
  const next = { ...current, enabled };
  await updateJson('tools.json', toolDefinitionListSchema, rows => rows.map(tool => tool.id === id ? next : tool));
  return next;
}

function includes(value: unknown, query: string): boolean {
  if (Array.isArray(value)) return value.some(item => includes(item, query));
  if (value && typeof value === 'object') return Object.values(value).some(item => includes(item, query));
  return String(value ?? '').toLowerCase().includes(query.toLowerCase());
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function appliesTo(applicableProducts: unknown, productId: string): boolean {
  return !Array.isArray(applicableProducts) || applicableProducts.length === 0 || applicableProducts.includes(productId);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function isActive(item: Record<string, unknown>, date: string): boolean {
  return String(item.startDate ?? '') <= date && String(item.endDate ?? '') >= date;
}

export async function executeTool(id: string, input: unknown) {
  const definition = await getTool(id);
  if (!definition) throw new RegistryInputError('Tool 不存在');
  if (!definition.enabled) throw new RegistryInputError('Tool 已停用');
  const schema = toolInputSchemas[id as keyof typeof toolInputSchemas];
  if (!schema) throw new RegistryInputError('Tool 尚未实现');
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new RegistryInputError(parsed.error.issues[0]?.message || 'Tool 输入无效');

  let data: unknown;
  if (id === 'query_products') {
    const filters = parsed.data as z.infer<typeof productQuerySchema>;
    const products = await listRecords('products');
    data = products.filter(product =>
      (!filters.query || includes(product, filters.query))
      && (!filters.category || product.category === filters.category)
      && (!filters.flavor || product.flavor === filters.flavor)
      && (!filters.tag || includes(product.tags, filters.tag))
      && (filters.maxPrice === undefined || Number(product.price) <= filters.maxPrice),
    ).slice(0, filters.limit);
  } else if (id === 'query_activities') {
    const filters = parsed.data as z.infer<typeof activityQuerySchema>;
    const today = filters.date ?? businessDate();
    const activities = await listRecords('activities');
    data = activities.filter(activity =>
      (!filters.productId || includes(activity.applicableProducts, filters.productId))
      && (!filters.activeOnly || (String(activity.startDate) <= today && String(activity.endDate) >= today)),
    );
  } else if (id === 'query_coupons') {
    const filters = parsed.data as z.infer<typeof couponQuerySchema>;
    const [coupons, users] = await Promise.all([
      listRecords('coupons'),
      listRecords('users'),
    ]);
    const user = filters.userId ? users.find(item => item.id === filters.userId) : undefined;
    if (filters.userId && !user) throw new RegistryInputError('用户不存在');
    const today = businessDate();
    data = coupons.filter(coupon =>
      isActive(coupon, today)
      && (!filters.productId || appliesTo(coupon.applicableProducts, filters.productId))
      && (filters.orderAmount === undefined || Number(coupon.threshold) <= filters.orderAmount)
      && (coupon.userType === '全部' || (coupon.userType === '新客' && user?.isNewCustomer === true)),
    );
  } else if (id === 'calculate_price') {
    const filters = parsed.data as z.infer<typeof priceSchema>;
    const [products, activities, coupons, users] = await Promise.all([
      listRecords('products'),
      listRecords('activities'),
      listRecords('coupons'),
      listRecords('users'),
    ]);
    const items = filters.items.map(item => {
      const product = products.find(row => row.id === item.productId);
      if (!product) throw new RegistryInputError(`商品 ${item.productId} 不存在`);
      return { productId: product.id, name: product.name, unitPrice: Number(product.price), quantity: item.quantity, subtotal: Number(product.price) * item.quantity };
    });
    const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
    const activity = filters.activityId ? activities.find(row => row.id === filters.activityId) : undefined;
    if (filters.activityId && !activity) throw new RegistryInputError('活动不存在');
    const coupon = filters.couponId ? coupons.find(row => row.id === filters.couponId) : undefined;
    if (filters.couponId && !coupon) throw new RegistryInputError('优惠券不存在');
    if (activity && coupon && (!activity.stackable || !coupon.stackable)) {
      throw new RegistryInputError('所选活动与优惠券不可叠加');
    }

    const today = businessDate();
    const activityProducts = stringList(activity?.applicableProducts);
    const activitySubtotal = activityProducts.length
      ? items.filter(item => activityProducts.includes(item.productId)).reduce((sum, item) => sum + item.subtotal, 0)
      : subtotal;
    const activityEligible = activity
      && isActive(activity, today)
      && activitySubtotal >= Number(activity.threshold);
    const activityDiscount = activityEligible
      ? activity.discountType === 'percent'
        ? roundMoney(activitySubtotal * Number(activity.discount) / 100)
        : Number(activity.discount)
      : 0;

    const user = filters.userId ? users.find(item => item.id === filters.userId) : undefined;
    if (filters.userId && !user) throw new RegistryInputError('用户不存在');
    const couponProducts = stringList(coupon?.applicableProducts);
    const couponSubtotal = couponProducts.length
      ? items.filter(item => couponProducts.includes(item.productId)).reduce((sum, item) => sum + item.subtotal, 0)
      : subtotal;
    const couponUserEligible = coupon?.userType === '全部'
      || (coupon?.userType === '新客' && user?.isNewCustomer === true);
    const couponEligible = coupon
      && isActive(coupon, today)
      && couponSubtotal >= Number(coupon.threshold)
      && couponUserEligible;
    const couponDiscount = couponEligible ? Number(coupon.amount) : 0;
    data = {
      items,
      subtotal: roundMoney(subtotal),
      activityDiscount: roundMoney(activityDiscount),
      couponDiscount: roundMoney(couponDiscount),
      total: roundMoney(Math.max(0, subtotal - activityDiscount - couponDiscount)),
      currency: 'CNY',
    };
  } else if (id === 'query_orders') {
    const filters = parsed.data as z.infer<typeof orderQuerySchema>;
    const orders = await listRecords('orders');
    data = orders.filter(order =>
      (!filters.orderNo || includes(order.orderNo, filters.orderNo))
      && (!filters.userId || order.userId === filters.userId),
    );
  } else {
    const filters = parsed.data as z.infer<typeof logisticsQuerySchema>;
    const logistics = await listRecords('logistics');
    data = logistics.filter(item =>
      (!filters.orderNo || item.orderNo === filters.orderNo)
      && (!filters.trackingNo || item.trackingNo === filters.trackingNo),
    );
  }

  return {
    data,
    meta: { toolId: id, toolName: definition.name, source: definition.source },
  };
}
