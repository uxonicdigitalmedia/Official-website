/**
 * Database types for supabase-js.
 * Hand-written to match supabase/migrations for Phase 1. Once the Supabase project exists,
 * regenerate with:  npx supabase gen types typescript --project-id <id> > web/src/lib/database.types.ts
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type OrgRole = 'admin' | 'manager' | 'employee';
type MemberStatus = 'active' | 'deactivated';
type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'halted' | 'cancelled' | 'expired';

type Table<Row, Insert = never, Update = never> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Address = { line1?: string; line2?: string; city?: string; pincode?: string };

export type ProfileRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  locale: 'en' | 'ta';
  created_at: string;
  updated_at: string;
};

export type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  state_code: string | null;
  address: Address;
  logo_path: string | null;
  timezone: string;
  currency: 'INR';
  status: 'active' | 'suspended';
  deletion_requested_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type MembershipRow = {
  org_id: string;
  user_id: string;
  role: OrgRole;
  status: MemberStatus;
  invited_by: string | null;
  created_at: string;
  updated_at: string;
};

export type InvitationRow = {
  id: string;
  org_id: string;
  email: string;
  role: OrgRole;
  invited_by: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export type OrgSettingsRow = {
  org_id: string;
  invoice_prefix: string;
  quote_prefix: string;
  default_terms_days: number;
  default_tax_rate: number;
  upi_id: string | null;
  bank_details: Json;
  invoice_notes: string | null;
  invoice_terms: string | null;
  auto_reminders: boolean;
  reminder_every_days: number;
  quote_valid_days: number;
  updated_at: string;
};

export type PlanKind = 'suite' | 'app';
export type PlanRow = {
  code: string;
  name: string;
  /** suite = UXONIC Books (every app); app = one app on its own. */
  kind: PlanKind;
  tagline: string | null;
  price_monthly_paise: number;
  price_yearly_paise: number;
  max_users: number;
  max_contacts: number;
  max_invoices_per_month: number | null;
  max_employees: number | null;
  modules: string[];
  features: Record<string, boolean>;
  is_active: boolean;
  sort_order: number;
};

export type ModuleRow = { key: string; name: string; description: string | null; status: 'live' | 'coming_soon'; sort_order: number };

export type SubscriptionPaymentRow = {
  id: string;
  org_id: string;
  rzp_payment_id: string | null;
  plan_code: string | null;
  amount_paise: number;
  currency: string;
  status: 'captured' | 'failed' | 'refunded';
  paid_at: string | null;
  method: 'razorpay' | 'upi' | 'bank' | 'cash' | 'cheque' | 'other';
  cycle: 'monthly' | 'yearly' | null;
  reference: string | null;
  note: string | null;
  invoice_no: string | null;
  period_start: string | null;
  period_end: string | null;
  receipt_sent_at: string | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  org_id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  data: Record<string, string>;
  read_at: string | null;
  created_at: string;
};

export type SupportTicketRow = {
  id: string;
  org_id: string;
  created_by: string | null;
  subject: string;
  body: string;
  status: 'open' | 'pending' | 'closed';
  last_message_at: string;
  last_from: 'customer' | 'uxonic';
  created_at: string;
  updated_at: string;
};

export type SupportMessageRow = {
  id: string;
  ticket_id: string;
  author_kind: 'customer' | 'uxonic';
  author_id: string | null;
  body: string;
  created_at: string;
};

export type OrgAccess = {
  org_id: string;
  role: OrgRole;
  org_status: 'active' | 'suspended';
  writable: boolean;
  subscription: {
    status: SubscriptionStatus;
    plan_code: string;
    plan_name: string;
    plan_kind: PlanKind;
    cycle: 'monthly' | 'yearly';
    trial_ends_at: string | null;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
    /** Paid by UPI / bank outside Razorpay: access ends with current_period_end. */
    manual: boolean;
  };
  modules: string[];
  features: Record<string, boolean>;
  limits: { max_users: number; max_contacts: number; max_invoices_per_month: number | null; max_employees: number | null };
  usage: { seats: number };
  permissions: string[];
};


// ---------------------------------------------------------------- CRM
export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'unqualified' | 'converted' | 'lost';
export type CrmPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type StageKind = 'open' | 'won' | 'lost';
export type ActivityKind = 'note' | 'call' | 'email' | 'meeting' | 'status_change' | 'task' | 'system';

export type LeadSourceRow = { id: string; org_id: string; name: string; sort_order: number; is_active: boolean; created_at: string };
export type TagRow = { id: string; org_id: string; name: string; color: string; created_at: string };

export type CompanyRow = {
  id: string; org_id: string; name: string; industry: string | null; phone: string | null; email: string | null;
  website: string | null; gstin: string | null; state_code: string | null; address: Address; notes: string | null; owner_id: string | null;
  created_by: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};

export type ContactRow = {
  id: string; org_id: string; company_id: string | null; name: string; email: string | null; phone: string | null;
  designation: string | null; notes: string | null; owner_id: string | null; created_by: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};

export type LeadRow = {
  id: string; org_id: string; name: string; phone: string | null; email: string | null; company_name: string | null;
  source_id: string | null; status: LeadStatus; priority: CrmPriority; owner_id: string; follow_up_at: string | null;
  notes: string | null; converted_contact_id: string | null; converted_at: string | null; created_by: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};

export type PipelineRow = { id: string; org_id: string; name: string; is_default: boolean; sort_order: number; created_at: string };
export type StageRow = { id: string; org_id: string; pipeline_id: string; name: string; position: number; kind: StageKind; probability: number };

export type DealRow = {
  id: string; org_id: string; pipeline_id: string; stage_id: string; title: string; value: number;
  contact_id: string | null; company_id: string | null; lead_id: string | null; owner_id: string;
  expected_close: string | null; probability: number | null; lost_reason: string | null; won_at: string | null;
  lost_at: string | null; position: number; created_by: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};

export type TaskRow = {
  id: string; org_id: string; title: string; description: string | null; assignee_id: string; due_at: string | null;
  remind_at: string | null; priority: CrmPriority; status: TaskStatus; completed_at: string | null;
  lead_id: string | null; contact_id: string | null; deal_id: string | null; created_by: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};

export type ActivityRow = {
  id: string; org_id: string; kind: ActivityKind; body: string | null; data: Record<string, string | null>;
  lead_id: string | null; contact_id: string | null; company_id: string | null; deal_id: string | null;
  actor_id: string | null; created_at: string;
};

export type CrmOverview = {
  total_leads: number; new_leads_month: number; converted_month: number; customers: number; active_deals: number;
  pipeline_value: number; won_value_month: number; my_open_tasks: number; overdue_tasks: number; followups_due: number;
  funnel: { status: LeadStatus; count: number }[];
  by_source: { source: string; count: number }[];
  by_stage: { stage: string; kind: StageKind; count: number; value: number }[];
};

export type CrmReport = {
  leads: number; converted: number;
  by_source: { name: string; count: number }[];
  by_status: { name: LeadStatus; count: number }[];
  won: { count: number; value: number }; lost: { count: number; value: number };
  won_by_month: { month: string; won: number; lost: number }[];
  followups: { due: number; on_time: number; late: number; open_overdue: number };
  team: { user_id: string; name: string | null; leads: number; deals_won: number; value_won: number; tasks_done: number }[];
};

type Ins<R, Req extends keyof R> = Partial<R> & Pick<R, Req>;

// ---------------------------------------------------------------- Billing
export type InvoiceStatus = 'draft' | 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'void';
export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired';
export type PaymentMethod = 'upi' | 'bank_transfer' | 'cash' | 'card' | 'cheque' | 'other';
export type ExpenseStatus = 'submitted' | 'approved' | 'rejected';
export type BillTo = { name?: string; gstin?: string; email?: string; phone?: string; line1?: string; line2?: string; city?: string; pincode?: string; state_code?: string };

type DocCommon = {
  id: string; org_id: string; number: string | null; seq: number | null; fy: string | null;
  contact_id: string | null; company_id: string | null; deal_id: string | null; bill_to: BillTo; place_of_supply: string;
  issue_date: string; notes: string | null; terms: string | null;
  subtotal: number; discount_total: number; taxable_total: number; cgst: number; sgst: number; igst: number; round_off: number; total: number;
  share_token: string; owner_id: string; created_by: string | null; issued_at: string | null; sent_at: string | null;
  created_at: string; updated_at: string;
};
export type InvoiceRow = DocCommon & {
  status: InvoiceStatus; due_date: string; quotation_id: string | null; amount_paid: number; balance: number;
  last_reminded_at: string | null; voided_at: string | null; void_reason: string | null; warehouse_id: string | null;
};
export type QuotationRow = DocCommon & { status: QuoteStatus; valid_until: string; converted_invoice_id: string | null; decided_at: string | null };
export type DocItemRow = {
  id: string; org_id: string; document_id: string; position: number; description: string; hsn_sac: string | null;
  quantity: number; unit: string | null; rate: number; discount_pct: number; tax_rate: number; product_id: string | null;
  gross: number; discount: number; taxable: number; cgst: number; sgst: number; igst: number; amount: number;
};
export type PaymentRow = {
  id: string; org_id: string; invoice_id: string; amount: number; paid_on: string; method: PaymentMethod;
  reference: string | null; notes: string | null; created_by: string | null; created_at: string;
};
export type ExpenseCategoryRow = { id: string; org_id: string; name: string; is_active: boolean; sort_order: number };
export type ExpenseRow = {
  id: string; org_id: string; expense_date: string; category_id: string; vendor: string | null; amount: number; tax_amount: number;
  total: number; payment_method: PaymentMethod; reference: string | null; notes: string | null; receipt_path: string | null;
  status: ExpenseStatus; submitted_by: string; decided_by: string | null; decided_at: string | null; reject_reason: string | null;
  created_at: string; updated_at: string;
};
export type BillingOverview = {
  revenue_month: number; collected_month: number; outstanding: number; unpaid_count: number; overdue_amount: number; overdue_count: number;
  quotes_open: number; monthly: { month: string; invoiced: number; collected: number }[];
  overdue: { id: string; number: string; customer: string | null; due_date: string; balance: number }[];
};
export type BillingReport = {
  sales: { count: number; taxable: number; total: number }; tax: { cgst: number; sgst: number; igst: number };
  collections: number; collections_by_method: { method: PaymentMethod; amount: number }[];
  by_month: { month: string; sales: number; collected: number }[];
  ageing: { current: number; d1_30: number; d31_60: number; d61_90: number; d90_plus: number };
  expenses: { amount: number; tax: number; by_category: { name: string; amount: number }[] };
  profit: number;
};
export type StatementRow = { entry_date: string; kind: 'invoice' | 'payment'; ref: string | null; invoice_id: string; debit: number; credit: number; balance: number };

// ---------------------------------------------------------------- ERP
export type ProductType = 'goods' | 'service';
export type MovementType = 'opening' | 'purchase_in' | 'sale_out' | 'sale_return' | 'adjustment_in' | 'adjustment_out' | 'transfer_in' | 'transfer_out';
export type PoStatus = 'draft' | 'ordered' | 'partially_received' | 'received' | 'cancelled';
export type ProductCategoryRow = { id: string; org_id: string; name: string; created_at: string };
export type WarehouseRow = { id: string; org_id: string; name: string; code: string | null; address: Address; state_code: string | null; is_default: boolean; is_active: boolean; created_at: string };
export type ProductRow = {
  id: string; org_id: string; type: ProductType; name: string; sku: string | null; barcode: string | null; category_id: string | null; unit: string;
  hsn_sac: string | null; tax_rate: number; sale_price: number; purchase_price: number; track_stock: boolean; reorder_level: number;
  description: string | null; is_active: boolean; created_by: string | null; created_at: string; updated_at: string;
  purchase_unit: string | null; units_per_purchase: number | null;
  mrp: number | null; parent_id: string | null; variant_attrs: { size?: string; colour?: string } | null; has_variants: boolean;
};
export type StockLevelRow = { org_id: string; product_id: string; warehouse_id: string; quantity: number; updated_at: string };
export type StockMovementRow = {
  id: string; org_id: string; product_id: string; warehouse_id: string; type: MovementType; quantity: number; unit_cost: number | null;
  source_type: 'invoice' | 'purchase_order' | 'transfer' | 'manual' | null; source_id: string | null; transfer_id: string | null;
  note: string | null; created_by: string | null; created_at: string;
};
export type SupplierRow = {
  id: string; org_id: string; name: string; contact_person: string | null; phone: string | null; email: string | null; gstin: string | null;
  state_code: string | null; address: Address; notes: string | null; is_active: boolean; created_by: string | null; created_at: string; updated_at: string;
};
export type PurchaseOrderRow = {
  id: string; org_id: string; number: string | null; seq: number | null; fy: string | null; status: PoStatus; supplier_id: string; warehouse_id: string;
  order_date: string; expected_date: string | null; notes: string | null; subtotal: number; tax_total: number; total: number;
  created_by: string | null; ordered_at: string | null; created_at: string; updated_at: string;
};
export type PurchaseOrderItemRow = {
  id: string; org_id: string; po_id: string; position: number; product_id: string; description: string; quantity: number; received_qty: number;
  rate: number; tax_rate: number; amount: number;
};
export type ErpOverview = {
  products: number; stock_value: number; low_stock_count: number; out_of_stock_count: number; open_pos: number;
  low_stock: { id: string; name: string; unit: string; qty: number; reorder: number }[];
  by_warehouse: { name: string; value: number }[];
  movements_30d: { type: MovementType; qty: number }[];
};

// ---------------------------------------------------------------- HR
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern';
export type AttendanceStatus = 'present' | 'half_day' | 'absent' | 'on_leave';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type DepartmentRow = { id: string; org_id: string; name: string; created_at: string };
export type ShiftRow = { id: string; org_id: string; name: string; start_time: string; end_time: string; grace_minutes: number; is_default: boolean; created_at: string };
export type EmployeeRow = {
  id: string; org_id: string; user_id: string | null; employee_code: string | null; full_name: string; email: string | null; phone: string | null;
  department_id: string | null; designation: string | null; shift_id: string | null; manager_id: string | null; employment_type: EmploymentType;
  date_of_joining: string | null; date_of_birth: string | null; weekly_offs: number[]; address: Address; emergency_contact: string | null;
  notes: string | null; is_active: boolean; exit_date: string | null; created_by: string | null; created_at: string; updated_at: string;
};
export type HolidayRow = { id: string; org_id: string; date: string; name: string; created_at: string };
export type EmployeePayRow = { org_id: string; employee_id: string; monthly_salary: number; absent_deduction: number | null; updated_at: string };
export type PayslipRow = {
  id: string; org_id: string; employee_id: string; month: string;
  working_days: number; paid_days: number; present_days: number; half_days: number; leave_days: number; lost_days: number; unmarked_days: number;
  monthly_salary: number; absent_rate: number | null; absent_amount: number; earned: number;
  allowances: number; bonus: number; deductions: number; net_pay: number;
  status: 'draft' | 'paid'; paid_on: string | null; payment_method: string | null; note: string | null; created_at: string; updated_at: string;
};
export type HrLocationRow = { id: string; org_id: string; name: string; lat: number; lng: number; radius_m: number; created_at: string };
export type GeofenceMode = 'off' | 'warn' | 'block';
export type HrPolicyRow = { org_id: string; geofence: GeofenceMode; updated_at: string };
export type LeaveTypeRow = { id: string; org_id: string; name: string; code: string; annual_quota: number; is_paid: boolean; is_active: boolean; created_at: string };
export type AttendanceRow = {
  id: string; org_id: string; employee_id: string; date: string; check_in: string | null; check_out: string | null; status: AttendanceStatus;
  late_minutes: number; worked_minutes: number | null; check_in_location: { lat: number; lng: number; accuracy?: number } | null;
  check_in_distance_m: number | null; check_in_outside: boolean;
  source: 'self' | 'manager'; note: string | null; updated_by: string | null; created_at: string; updated_at: string;
};
export type LeaveRequestRow = {
  id: string; org_id: string; employee_id: string; leave_type_id: string; from_date: string; to_date: string; half_day: boolean; days: number;
  reason: string | null; status: LeaveStatus; decided_by: string | null; decided_at: string | null; decision_note: string | null;
  created_by: string | null; created_at: string; updated_at: string;
};
export type LeaveBalance = { leave_type_id: string; name: string; code: string; paid: boolean; quota: number; used: number; pending: number; balance: number | null };
export type DayCode = 'P' | 'H' | 'A' | 'L' | 'HO' | 'WO' | '';
export type HrMonth = {
  from: string; to: string; holidays: { date: string; name: string }[];
  employees: { id: string; name: string; code: string | null; department: string | null; cells: DayCode[]; present: number; half: number; absent: number; leave: number; late: number; worked_minutes: number }[];
};
export type HrOverview = {
  today: string;
  team: { headcount: number; present: number; late: number; on_leave: number; not_in: number; pending_leaves: number;
    not_in_list: { id: string; name: string; phone: string | null }[]; departments: { name: string; value: number }[] } | null;
  me: { employee_id: string; attendance: AttendanceRow | null; open: AttendanceRow | null } | null;
  holidays: { date: string; name: string }[];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, never, Partial<Pick<ProfileRow, 'full_name' | 'phone' | 'locale'>>>;
      organizations: Table<
        OrganizationRow,
        never,
        Partial<Pick<OrganizationRow, 'name' | 'phone' | 'email' | 'gstin' | 'state_code' | 'address' | 'logo_path' | 'timezone'>>
      >;
      memberships: Table<MembershipRow, never, Partial<Pick<MembershipRow, 'role' | 'status'>>>;
      invitations: Table<InvitationRow>;
      org_settings: Table<
        OrgSettingsRow,
        never,
        Partial<Omit<OrgSettingsRow, 'org_id' | 'updated_at'>>
      >;
      plans: Table<PlanRow>;
      business_types: Table<{ code: string; name: string; description: string | null; icon: string; features: Json; sort_order: number; is_active: boolean; created_at: string; updated_at: string }>;
      modules: Table<ModuleRow>;
      subscription_payments: Table<SubscriptionPaymentRow>;
      notifications: Table<NotificationRow, never, Pick<NotificationRow, 'read_at'>>;
      support_tickets: Table<
        SupportTicketRow,
        Pick<SupportTicketRow, 'org_id' | 'created_by' | 'subject' | 'body'>
      >;
      support_messages: Table<SupportMessageRow, never, never>;
      lead_sources: Table<LeadSourceRow, Ins<LeadSourceRow, 'org_id' | 'name'>, Partial<LeadSourceRow>>;
      tags: Table<TagRow, Ins<TagRow, 'org_id' | 'name'>, Partial<TagRow>>;
      companies: Table<CompanyRow, Ins<CompanyRow, 'org_id' | 'name' | 'created_by'>, Partial<CompanyRow>>;
      contacts: Table<ContactRow, Ins<ContactRow, 'org_id' | 'name' | 'created_by'>, Partial<ContactRow>>;
      leads: Table<LeadRow, Ins<LeadRow, 'org_id' | 'name' | 'owner_id' | 'created_by'>, Partial<LeadRow>>;
      pipelines: Table<PipelineRow, Ins<PipelineRow, 'org_id' | 'name'>, Partial<PipelineRow>>;
      pipeline_stages: Table<StageRow, Ins<StageRow, 'org_id' | 'pipeline_id' | 'name' | 'position'>, Partial<StageRow>>;
      deals: Table<DealRow, Ins<DealRow, 'org_id' | 'pipeline_id' | 'stage_id' | 'title' | 'owner_id' | 'created_by'>, Partial<DealRow>>;
      tasks: Table<TaskRow, Ins<TaskRow, 'org_id' | 'title' | 'assignee_id' | 'created_by'>, Partial<TaskRow>>;
      activities: Table<ActivityRow, Ins<ActivityRow, 'org_id' | 'kind' | 'actor_id'>, never>;
      invoices: Table<InvoiceRow, never, Partial<Pick<InvoiceRow, 'place_of_supply' | 'sent_at' | 'last_reminded_at' | 'owner_id'>>>;
      quotations: Table<QuotationRow, never, Partial<Pick<QuotationRow, 'place_of_supply' | 'sent_at' | 'owner_id'>>>;
      invoice_items: Table<DocItemRow>;
      quotation_items: Table<DocItemRow>;
      payments: Table<PaymentRow, Ins<PaymentRow, 'org_id' | 'invoice_id' | 'amount' | 'paid_on' | 'created_by'>, Partial<PaymentRow>>;
      expense_categories: Table<ExpenseCategoryRow, Ins<ExpenseCategoryRow, 'org_id' | 'name'>, Partial<ExpenseCategoryRow>>;
      expenses: Table<ExpenseRow, Ins<ExpenseRow, 'org_id' | 'expense_date' | 'category_id' | 'amount' | 'submitted_by'>, Partial<ExpenseRow>>;
      product_categories: Table<ProductCategoryRow, Ins<ProductCategoryRow, 'org_id' | 'name'>, Partial<ProductCategoryRow>>;
      warehouses: Table<WarehouseRow, Ins<WarehouseRow, 'org_id' | 'name'>, Partial<WarehouseRow>>;
      products: Table<ProductRow, Ins<ProductRow, 'org_id' | 'name' | 'created_by'>, Partial<ProductRow>>;
      stock_levels: Table<StockLevelRow>;
      stock_movements: Table<StockMovementRow>;
      suppliers: Table<SupplierRow, Ins<SupplierRow, 'org_id' | 'name' | 'created_by'>, Partial<SupplierRow>>;
      purchase_orders: Table<PurchaseOrderRow>;
      purchase_order_items: Table<PurchaseOrderItemRow>;
      departments: Table<DepartmentRow, Ins<DepartmentRow, 'org_id' | 'name'>, Partial<DepartmentRow>>;
      shifts: Table<ShiftRow, Ins<ShiftRow, 'org_id' | 'name' | 'start_time' | 'end_time'>, Partial<ShiftRow>>;
      employees: Table<EmployeeRow, Ins<EmployeeRow, 'org_id' | 'full_name' | 'created_by'>, Partial<EmployeeRow>>;
      holidays: Table<HolidayRow, Ins<HolidayRow, 'org_id' | 'date' | 'name'>, Partial<HolidayRow>>;
      hr_locations: Table<HrLocationRow, Ins<HrLocationRow, 'org_id' | 'name' | 'lat' | 'lng'>, Partial<HrLocationRow>>;
      hr_policies: Table<HrPolicyRow, Ins<HrPolicyRow, 'org_id'>, Partial<HrPolicyRow>>;
      leave_types: Table<LeaveTypeRow, Ins<LeaveTypeRow, 'org_id' | 'name' | 'code'>, Partial<LeaveTypeRow>>;
      attendance: Table<AttendanceRow>;
      employee_pay: Table<EmployeePayRow, never, never>;
      payslips: Table<PayslipRow, never, never>;
      leave_requests: Table<LeaveRequestRow, Ins<LeaveRequestRow, 'org_id' | 'employee_id' | 'leave_type_id' | 'from_date' | 'to_date' | 'created_by'>, never>;
    };
    Views: { [_ in never]: never };
    Functions: {
      create_organization: {
        Args: { p_name: string; p_phone?: string | null; p_state_code?: string | null; p_gstin?: string | null; p_timezone?: string; p_plan?: string | null };
        Returns: { id: string; slug: string; plan: string };
      };
      org_access: { Args: { p_org: string }; Returns: OrgAccess };
      support_reply: { Args: { p_ticket: string; p_body: string }; Returns: string };
      create_invitation: {
        Args: { p_org: string; p_email: string; p_role: OrgRole };
        Returns: { id: string; token: string; email: string; role: OrgRole; org_name: string };
      };
      revoke_invitation: { Args: { p_invitation: string }; Returns: undefined };
      invitation_preview: {
        Args: { p_token: string };
        Returns: { org_name: string; role: OrgRole; email_hint: string; valid: boolean } | null;
      };
      accept_invitation: { Args: { p_token: string }; Returns: { org_id: string; slug: string } };
      leave_organization: { Args: { p_org: string }; Returns: undefined };
      workspace_blocked: { Args: { p_slug: string }; Returns: boolean };
      org_business: { Args: { p_org: string }; Returns: { business_type: string | null; business_type_name: string | null; features: Json; customised: boolean } | null };
      set_business_type: { Args: { p_org: string; p_type: string }; Returns: Json };
      save_product_features: { Args: { p_org: string; p_features: Json }; Returns: Json };
      next_barcode: { Args: { p_org: string }; Returns: string };
      record_stock_batch: { Args: { p_product: string; p_warehouse: string; p_kind: string; p_quantity: number; p_batch: string; p_expiry: string | null; p_note?: string | null; p_unit_cost?: number | null }; Returns: undefined };
      stock_batches: { Args: { p_org: string; p_product?: string | null; p_days?: number | null }; Returns: { product_id: string; product_name: string; unit: string; warehouse_id: string; warehouse_name: string; batch_no: string | null; expiry_date: string | null; quantity: number }[] };
      instant_bill: { Args: { p_org: string; p_bill: Json }; Returns: Json };
      add_product_variants: { Args: { p_parent: string; p_variants: Json }; Returns: { ids: string[] } };
      my_account_deletion_preview: { Args: Record<string, never>; Returns: { org_id: string; name: string; slug: string; action: 'delete' | 'leave' | 'blocked' }[] };
      delete_my_account: { Args: { p_confirm: string }; Returns: { deleted_workspaces: string[] } };
      crm_soft_delete: { Args: { p_table: 'leads' | 'contacts' | 'companies' | 'deals' | 'tasks'; p_ids: string[] }; Returns: number };
      convert_lead: {
        Args: { p_lead: string; p_create_company?: boolean; p_deal_title?: string | null; p_deal_value?: number | null };
        Returns: { contact_id: string; company_id: string | null; deal_id: string | null };
      };
      import_leads: {
        Args: { p_org: string; p_rows: Json };
        Returns: { inserted: number; skipped: { row: number; reason: string }[] };
      };
      export_leads: { Args: { p_org: string }; Returns: Record<string, string | null>[] };
      export_contacts: { Args: { p_org: string }; Returns: Record<string, string | null>[] };
      crm_search: { Args: { p_org: string; p_q: string }; Returns: { kind: 'lead' | 'contact' | 'company'; id: string; title: string; subtitle: string | null }[] };
      crm_overview: { Args: { p_org: string }; Returns: CrmOverview };
      crm_report: { Args: { p_org: string; p_from: string; p_to: string }; Returns: CrmReport };
      save_billing_document: { Args: { p_kind: 'invoice' | 'quotation'; p_id: string | null; p_header: Json; p_items: Json }; Returns: string };
      issue_document: { Args: { p_kind: 'invoice' | 'quotation'; p_id: string }; Returns: string };
      decide_quotation: { Args: { p_id: string; p_status: 'accepted' | 'rejected' }; Returns: undefined };
      convert_quote_to_invoice: { Args: { p_id: string }; Returns: string };
      void_invoice: { Args: { p_id: string; p_reason: string }; Returns: undefined };
      customer_statement: { Args: { p_org: string; p_contact: string | null; p_company: string | null }; Returns: StatementRow[] };
      billing_overview: { Args: { p_org: string }; Returns: BillingOverview };
      billing_report: { Args: { p_org: string; p_from: string; p_to: string }; Returns: BillingReport };
      record_stock: {
        Args: { p_product: string; p_warehouse: string; p_kind: 'in' | 'out' | 'count' | 'transfer' | 'opening'; p_quantity: number; p_note?: string | null; p_to_warehouse?: string | null; p_unit_cost?: number | null };
        Returns: undefined;
      };
      save_purchase_order: { Args: { p_id: string | null; p_header: Json; p_items: Json }; Returns: string };
      order_purchase_order: { Args: { p_id: string }; Returns: string };
      receive_purchase_order: { Args: { p_id: string; p_lines: Json }; Returns: undefined };
      cancel_purchase_order: { Args: { p_id: string }; Returns: undefined };
      erp_overview: { Args: { p_org: string }; Returns: ErpOverview };
      hr_check_in: { Args: { p_org: string; p_location?: Json | null }; Returns: AttendanceRow };
      hr_check_out: { Args: { p_org: string }; Returns: AttendanceRow };
      hr_set_attendance: { Args: { p_employee: string; p_date: string; p_status: AttendanceStatus | null; p_check_in?: string | null; p_check_out?: string | null; p_note?: string | null }; Returns: undefined };
      hr_decide_leave: { Args: { p_id: string; p_status: 'approved' | 'rejected'; p_note?: string | null }; Returns: undefined };
      hr_cancel_leave: { Args: { p_id: string }; Returns: undefined };
      hr_leave_balances: { Args: { p_employee: string; p_year?: number | null }; Returns: LeaveBalance[] };
      hr_month: { Args: { p_org: string; p_month: string }; Returns: HrMonth };
      hr_set_pay: { Args: { p_employee: string; p_salary: number; p_absent_deduction: number | null }; Returns: undefined };
      hr_payroll_generate: { Args: { p_org: string; p_month: string }; Returns: number };
      hr_payslip_update: { Args: { p_id: string; p_allowances: number; p_bonus: number; p_deductions: number; p_note: string | null }; Returns: undefined };
      hr_payslip_status: { Args: { p_id: string; p_status: 'draft' | 'paid'; p_paid_on?: string | null; p_method?: string | null }; Returns: undefined };
      hr_overview: { Args: { p_org: string }; Returns: HrOverview };
    };
    Enums: { org_role: OrgRole; member_status: MemberStatus; subscription_status: SubscriptionStatus; lead_status: LeadStatus };
    CompositeTypes: { [_ in never]: never };
  };
};
