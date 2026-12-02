import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { unwrap, unwrapMaybe } from '@/lib/errors';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import type { Json, MovementType, ProductRow, PurchaseOrderItemRow, PurchaseOrderRow, StockMovementRow, SupplierRow, WarehouseRow } from '@/lib/database.types';

export const PAGE_SIZE = 25;

function useKeys() {
  const { org } = useOrg();
  return { orgId: org.id, base: ['erp', org.id] as const };
}
function useInvalidate() {
  const qc = useQueryClient();
  const { base } = useKeys();
  return (...parts: string[]) => qc.invalidateQueries({ queryKey: [...base, ...parts] });
}
const term = (q: string) => q.replace(/[,()*\\%]/g, ' ').trim().slice(0, 80);
const changed = <T,>(rows: T[] | null): T => {
  if (!rows || rows.length === 0) throw Object.assign(new Error('forbidden'), { code: '42501' });
  return rows[0]!;
};

// ---------------------------------------------------------------- reference data
export function useWarehouses() {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'warehouses'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('warehouses').select('*').eq('org_id', orgId).order('is_default', { ascending: false }).order('name')) as WarehouseRow[],
  });
}

export function useCategories() {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'categories'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('product_categories').select('*').eq('org_id', orgId).order('name')),
  });
}

// ---------------------------------------------------------------- products
export type ProductWithStock = ProductRow & { stock: number; variant_count?: number };

export function useProducts(f: { q?: string; category?: string; filter?: '' | 'low' | 'out' | 'inactive'; page?: number }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'products', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('products').select('*, stock_levels(quantity)', { count: 'exact' }).eq('org_id', orgId).eq('is_active', f.filter !== 'inactive');
      const t = term(f.q ?? '');
      if (t) q = q.or(`name.ilike.%${t}%,sku.ilike.%${t}%,barcode.ilike.%${t}%,hsn_sac.ilike.%${t}%`);
      else q = q.is('parent_id', null); // variants are listed under their product unless searching
      if (f.category) q = q.eq('category_id', f.category);
      const res = await q.order('name').range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      let rows = (unwrap(res) as unknown as (ProductRow & { stock_levels: { quantity: number }[] })[]).map(({ stock_levels, ...p }) => ({
        ...p, stock: (stock_levels ?? []).reduce((a, l) => a + Number(l.quantity), 0),
      })) as ProductWithStock[];
      // A product with sizes/colours: its stock is the sum of its variants'.
      const parents = rows.filter((p) => p.has_variants).map((p) => p.id);
      if (parents.length) {
        const kids = unwrap(await supabase.from('products').select('parent_id, stock_levels(quantity)').in('parent_id', parents).eq('is_active', true)) as unknown as { parent_id: string; stock_levels: { quantity: number }[] }[];
        rows = rows.map((p) => {
          if (!p.has_variants) return p;
          const mine = kids.filter((k) => k.parent_id === p.id);
          return { ...p, variant_count: mine.length, stock: mine.reduce((a, k) => a + (k.stock_levels ?? []).reduce((b, l) => b + Number(l.quantity), 0), 0) };
        });
      }
      // Low / out of stock are computed from the summed levels (shown page-wise).
      if (f.filter === 'low') rows = rows.filter((p) => p.track_stock && Number(p.reorder_level) > 0 && p.stock <= Number(p.reorder_level));
      if (f.filter === 'out') rows = rows.filter((p) => p.track_stock && p.stock <= 0);
      return { rows, total: res.count ?? 0, page };
    },
  });
}

export function useProductOptions(q: string) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'products', 'options', q],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase.from('products').select('*').eq('org_id', orgId).eq('is_active', true).eq('has_variants', false);
      const t = term(q);
      if (t) query = query.or(`name.ilike.%${t}%,sku.ilike.%${t}%,barcode.ilike.${t}%`);
      return unwrap(await query.order('name').limit(20)) as ProductRow[];
    },
  });
}

export function useProduct(id: string | undefined) {
  const { base } = useKeys();
  return useQuery({
    queryKey: [...base, 'products', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      const p = unwrapMaybe(await supabase.from('products').select('*').eq('id', id!).maybeSingle()) as ProductRow | null;
      if (!p) return null;
      const levels = unwrap(await supabase.from('stock_levels').select('*').eq('product_id', id!));
      return { product: p, levels };
    },
  });
}

type ProductWrite = Partial<Omit<ProductRow, 'id' | 'org_id' | 'created_at' | 'updated_at' | 'created_by'>>;
export function useSaveProduct() {
  const { orgId } = useKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: ProductWrite }): Promise<ProductRow> => {
      if (id) return changed(unwrap(await supabase.from('products').update(values).eq('id', id).select()));
      return unwrap(await supabase.from('products').insert({ ...values, name: values.name!, org_id: orgId, created_by: user!.id }).select().single());
    },
    onSuccess: () => { void invalidate('products'); void invalidate('overview'); },
  });
}

// ---------------------------------------------------------------- sizes & colours (variants)
export type VariantWithStock = ProductRow & { stock: number };
export function useVariants(parentId: string | undefined) {
  const { base } = useKeys();
  return useQuery({
    queryKey: [...base, 'products', 'variants', parentId],
    enabled: !!parentId,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('products').select('*, stock_levels(quantity)').eq('parent_id', parentId!).order('created_at')) as unknown as (ProductRow & { stock_levels: { quantity: number }[] })[];
      return rows.map(({ stock_levels, ...p }) => ({ ...p, stock: (stock_levels ?? []).reduce((a, l) => a + Number(l.quantity), 0) })) as VariantWithStock[];
    },
  });
}

export type NewVariant = { attrs: { size?: string; colour?: string }; sale_price?: number; mrp?: number | null; purchase_price?: number; opening_qty?: number };
export function useAddVariants() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { parentId: string; variants: NewVariant[] }) =>
      unwrap(await supabase.rpc('add_product_variants', { p_parent: v.parentId, p_variants: v.variants as unknown as Json })),
    onSuccess: () => { void invalidate('products'); void invalidate('levels'); void invalidate('overview'); },
  });
}

/** Exact barcode / SKU lookup for a scanner (sellable products only). */
export async function findProductByCode(orgId: string, code: string): Promise<ProductRow | null> {
  const c = code.trim();
  if (!c || /[,()*\\%]/.test(c)) return null;
  const rows = unwrap(await supabase.from('products').select('*').eq('org_id', orgId).eq('is_active', true).eq('has_variants', false)
    .or(`barcode.eq.${c},sku.ilike.${c}`).limit(2)) as ProductRow[];
  return rows.find((p) => p.barcode === c) ?? rows[0] ?? null;
}

// ---------------------------------------------------------------- batch & expiry
export type BatchRow = { product_id: string; product_name: string; unit: string; warehouse_id: string; warehouse_name: string; batch_no: string | null; expiry_date: string | null; quantity: number };
export function useStockBatches(f: { product?: string; days?: number | null }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'levels', 'batches', f],
    queryFn: async () => unwrap(await supabase.rpc('stock_batches', { p_org: orgId, p_product: f.product ?? null, p_days: f.days ?? null })) as unknown as BatchRow[],
  });
}

// ---------------------------------------------------------------- stock
export function useRecordStock() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { productId: string; warehouseId: string; action: 'in' | 'out' | 'count' | 'transfer' | 'opening'; quantity: number; note?: string | undefined; toWarehouseId?: string | undefined; unitCost?: number | undefined; batchNo?: string | undefined; expiryDate?: string | undefined }) =>
      (v.batchNo || v.expiryDate) && (v.action === 'in' || v.action === 'opening')
        ? unwrap(await supabase.rpc('record_stock_batch', {
          p_product: v.productId, p_warehouse: v.warehouseId, p_kind: v.action, p_quantity: v.quantity,
          p_batch: v.batchNo ?? '', p_expiry: v.expiryDate || null, p_note: v.note ?? null, p_unit_cost: v.unitCost ?? null,
        }))
        : unwrap(await supabase.rpc('record_stock', {
          p_product: v.productId, p_warehouse: v.warehouseId, p_kind: v.action, p_quantity: v.quantity,
          p_note: v.note ?? null, p_to_warehouse: v.toWarehouseId ?? null, p_unit_cost: v.unitCost ?? null,
        })),
    onSuccess: () => { void invalidate('products'); void invalidate('movements'); void invalidate('levels'); void invalidate('overview'); },
  });
}

export type LevelWithProduct = { product_id: string; warehouse_id: string; quantity: number; product: Pick<ProductRow, 'id' | 'name' | 'sku' | 'unit' | 'purchase_price' | 'reorder_level'> };
export function useStockLevels(f: { warehouse?: string; q?: string }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'levels', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from('stock_levels').select('product_id, warehouse_id, quantity, product:products!inner(id, name, sku, unit, purchase_price, reorder_level, is_active)').eq('org_id', orgId).eq('product.is_active', true);
      if (f.warehouse) q = q.eq('warehouse_id', f.warehouse);
      const t = term(f.q ?? '');
      if (t) q = q.ilike('product.name', `%${t}%`);
      return unwrap(await q.limit(1000)) as unknown as LevelWithProduct[];
    },
  });
}

export type MovementWithRefs = StockMovementRow & { product: { id: string; name: string; unit: string } | null };
export function useMovements(f: { product?: string; warehouse?: string; type?: string; page?: number }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'movements', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('stock_movements').select('*, product:products(id, name, unit)', { count: 'exact' }).eq('org_id', orgId);
      if (f.product) q = q.eq('product_id', f.product);
      if (f.warehouse) q = q.eq('warehouse_id', f.warehouse);
      if (f.type) q = q.eq('type', f.type as MovementType);
      const res = await q.order('created_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as unknown as MovementWithRefs[], total: res.count ?? 0, page };
    },
  });
}

// ---------------------------------------------------------------- suppliers
export function useSuppliers(f: { q?: string; page?: number; all?: boolean }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'suppliers', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('suppliers').select('*', { count: 'exact' }).eq('org_id', orgId).eq('is_active', true);
      const t = term(f.q ?? '');
      if (t) q = q.or(`name.ilike.%${t}%,phone.ilike.%${t}%,gstin.ilike.%${t}%`);
      q = q.order('name');
      const res = f.all ? await q.limit(500) : await q.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as SupplierRow[], total: res.count ?? 0, page };
    },
  });
}

type SupplierWrite = Partial<Omit<SupplierRow, 'id' | 'org_id' | 'created_at' | 'updated_at' | 'created_by'>>;
export function useSaveSupplier() {
  const { orgId } = useKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: SupplierWrite }): Promise<SupplierRow> => {
      if (id) return changed(unwrap(await supabase.from('suppliers').update(values).eq('id', id).select()));
      return unwrap(await supabase.from('suppliers').insert({ ...values, name: values.name!, org_id: orgId, created_by: user!.id }).select().single());
    },
    onSuccess: () => invalidate('suppliers'),
  });
}

// ---------------------------------------------------------------- purchase orders
export type PoWithSupplier = PurchaseOrderRow & { supplier: { id: string; name: string } | null };
export function usePurchaseOrders(f: { status?: string; page?: number }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'pos', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('purchase_orders').select('*, supplier:suppliers(id, name)', { count: 'exact' }).eq('org_id', orgId);
      if (f.status) q = q.eq('status', f.status as never);
      const res = await q.order('order_date', { ascending: false }).order('created_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as unknown as PoWithSupplier[], total: res.count ?? 0, page };
    },
  });
}

export function usePurchaseOrder(id: string | undefined) {
  const { base } = useKeys();
  return useQuery({
    queryKey: [...base, 'pos', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      const po = unwrapMaybe(await supabase.from('purchase_orders').select('*, supplier:suppliers(*)').eq('id', id!).maybeSingle()) as (PurchaseOrderRow & { supplier: SupplierRow | null }) | null;
      if (!po) return null;
      const items = unwrap(await supabase.from('purchase_order_items').select('*').eq('po_id', id!).order('position')) as PurchaseOrderItemRow[];
      return { po, items };
    },
  });
}

export function useSavePurchaseOrder() {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; header: Record<string, unknown>; items: Record<string, unknown>[] }) =>
      unwrap(await supabase.rpc('save_purchase_order', { p_id: v.id ?? null, p_header: { ...v.header, org_id: orgId } as unknown as Json, p_items: v.items as unknown as Json })),
    onSuccess: () => invalidate('pos'),
  });
}

export function usePoAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id: string; action: 'order' | 'cancel' | 'delete' } | { id: string; action: 'receive'; lines: { item_id: string; quantity: number; batch_no?: string | null; expiry_date?: string | null }[] }) => {
      if (v.action === 'receive') { await supabase.rpc('receive_purchase_order', { p_id: v.id, p_lines: v.lines as unknown as Json }).then(unwrapMaybe); return null; }
      if (v.action === 'order') return unwrap(await supabase.rpc('order_purchase_order', { p_id: v.id }));
      if (v.action === 'cancel') { unwrapMaybe(await supabase.rpc('cancel_purchase_order', { p_id: v.id })); return null; }
      changed(unwrap(await supabase.from('purchase_orders').delete().eq('id', v.id).select('id')));
      return null;
    },
    onSuccess: () => { void invalidate('pos'); void invalidate('products'); void invalidate('movements'); void invalidate('levels'); void invalidate('overview'); },
  });
}

// ---------------------------------------------------------------- settings
export function useSaveWarehouse() {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; values: Partial<WarehouseRow> }) => {
      if (v.id) return changed(unwrap(await supabase.from('warehouses').update(v.values).eq('id', v.id).select()));
      return unwrap(await supabase.from('warehouses').insert({ ...v.values, name: v.values.name!, org_id: orgId }).select().single());
    },
    onSuccess: () => invalidate('warehouses'),
  });
}

export function useSaveCategory() {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (name: string) => unwrap(await supabase.from('product_categories').insert({ org_id: orgId, name }).select().single()),
    onSuccess: () => invalidate('categories'),
  });
}

export function useErpOverview(enabled = true) {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'overview'], enabled, queryFn: async () => unwrap(await supabase.rpc('erp_overview', { p_org: orgId })) });
}

export function useDeleteCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => { changed(unwrap(await supabase.from('product_categories').delete().eq('id', id).select('id'))); },
    onSuccess: () => { void invalidate('categories'); void invalidate('products'); },
  });
}

/** Products by id, in the given order (barcode labels). */
export function useProductsByIds(ids: string[]) {
  const { base } = useKeys();
  return useQuery({
    queryKey: [...base, 'products', 'ids', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('products').select('*').in('id', ids)) as ProductRow[];
      return ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is ProductRow => !!r);
    },
  });
}
