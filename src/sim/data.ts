/* Demo data for the flight deck. Every figure is illustrative and fictional.
   The six spine processes, the three cross-cutting processes, the partners and
   the two compliance gates follow the TradeCorp OS order model. */

export interface Market { id: string; label: string; short: string }
export interface Product { id: string; label: string; short: string; fob: number; perCarton: number }
export interface ShipWindow { days: number; buffer: number }

export const MARKETS: Market[] = [
  { id: 'eu', label: 'European Union', short: 'EU' },
  { id: 'us', label: 'United States', short: 'USA' },
  { id: 'uk', label: 'United Kingdom', short: 'UK' },
  { id: 'jp', label: 'Japan', short: 'JPN' },
];

export const PRODUCTS: Product[] = [
  { id: 'tee', label: 'Knit T-shirt', short: 'TEE', fob: 3.2, perCarton: 24 },
  { id: 'polo', label: 'Polo shirt', short: 'POLO', fob: 6.4, perCarton: 20 },
  { id: 'shirt', label: 'Woven shirt', short: 'SHIRT', fob: 9.8, perCarton: 18 },
  { id: 'hoodie', label: 'Fleece hoodie', short: 'HOODIE', fob: 11.2, perCarton: 12 },
  { id: 'denim', label: 'Denim trouser', short: 'DENIM', fob: 14.5, perCarton: 15 },
];

export const QTYS = [20000, 50000, 100000, 200000];

/* days = enquiry to cargo handover the buyer expects; window minus buffer = the fixed delivery day */
export const WINDOWS: ShipWindow[] = [
  { days: 75, buffer: 6 },
  { days: 90, buffer: 8 },
  { days: 120, buffer: 14 },
];

/* Buyer FOB minus factory FOB, as a share of buyer FOB ($3.20 vs $2.88 on the tee). */
export const MARGIN_RATE = 0.1;

/* The delivery date is fixed. A day lost is won back with overtime, an extra shift or
   air freight, at this share of the order value ($640 a day on the default order). */
export const RECOVERY_PCT_PER_DAY = 0.004;

export type StageId = '2.0' | '3.0' | '4.0' | '5.0' | '6.0' | '7.0';
export interface Stage {
  id: StageId;
  name: string;
  short: string;
  planDays: number; // at the 90-day window; 7.0 is the payment term and is not scaled
  ms: number;       // real flight time at 1x and cruise thrust
  paced: boolean;   // pace changes its cost (sampling and production)
}

export const STAGES: Stage[] = [
  { id: '2.0', name: 'Style and costing', short: 'STYLE', planDays: 6, ms: 13000, paced: false },
  { id: '3.0', name: 'Sampling and approval', short: 'SAMPLE', planDays: 28, ms: 15000, paced: true },
  { id: '4.0', name: 'Order and sourcing', short: 'ORDER', planDays: 4, ms: 13000, paced: false },
  { id: '5.0', name: 'Production and quality', short: 'PROD', planDays: 40, ms: 17000, paced: true },
  { id: '6.0', name: 'Shipment and export', short: 'SHIP', planDays: 4, ms: 14000, paced: false },
  { id: '7.0', name: 'Finance and settlement', short: 'CASH', planDays: 60, ms: 15000, paced: false },
];
export const HANDOVER_PLAN_DAYS = 82; // sum of 2.0 to 6.0 at the 90-day window

export const RAILS = [
  { id: '1.0', name: 'Parties and buyer rules', short: 'RULES' },
  { id: '8.0', name: 'Compliance and risk', short: 'COMPLY' },
  { id: '9.0', name: 'Enterprise services', short: 'PLATFORM' },
] as const;
export type RailId = (typeof RAILS)[number]['id'];
export type ProcessId = StageId | RailId;

export type PartnerId = 'buyer' | 'supp' | 'fact' | 'lab' | 'cert' | 'log' | 'cust' | 'bank' | 'team';
export interface Partner { id: PartnerId; name: string; code: string; side: -1 | 1; slot: number }
/* side and slot place each partner as a relay beacon on the horizon, left or right of the HUD */
export const PARTNERS: Partner[] = [
  { id: 'buyer', name: 'Buyer', code: 'BYR', side: -1, slot: 0 },
  { id: 'supp', name: 'Material supplier', code: 'MAT', side: -1, slot: 1 },
  { id: 'lab', name: 'Laboratory', code: 'LAB', side: -1, slot: 2 },
  { id: 'cert', name: 'Audit body', code: 'AUD', side: -1, slot: 3 },
  { id: 'fact', name: 'Factory', code: 'FAC', side: 1, slot: 0 },
  { id: 'log', name: 'Logistics', code: 'LOG', side: 1, slot: 1 },
  { id: 'cust', name: 'Customs', code: 'CUS', side: 1, slot: 2 },
  { id: 'bank', name: 'Bank', code: 'BNK', side: 1, slot: 3 },
  { id: 'team', name: 'Your team', code: 'TEAM', side: 1, slot: 4 },
];

export type FlowKind = 'data' | 'goods' | 'money' | 'control';

/* One exchange on the route. `from` = partner sends to the order; `to` = order sends to partner.
   `rail` marks work done by a cross-cutting process. Text uses {tokens} filled from the order. */
export interface StageEvent {
  t: number;
  from?: PartnerId;
  to?: PartnerId;
  rail?: RailId;
  kind: FlowKind;
  label: string;
  record?: string;
  gate?: { id: 0 | 1; state: 'hold' | 'clear' };
  lock?: boolean;
  cash?: boolean;
  coupling?: boolean;
}

export const STAGE_EVENTS: Record<StageId, StageEvent[]> = {
  '2.0': [
    { t: 0.1, from: 'buyer', kind: 'data', label: 'Enquiry, trend pack and techpack' },
    { t: 0.26, rail: '1.0', kind: 'data', label: 'Buyer rules: grading, tolerance, field map' },
    { t: 0.4, to: 'supp', kind: 'data', label: 'Price enquiry for {fabric}' },
    { t: 0.54, from: 'supp', kind: 'data', label: 'Price and proforma invoice' },
    { t: 0.7, rail: '9.0', kind: 'data', label: 'Cost sheet', record: 'CS-24117 · {buyerFob} / {factFob}' },
    { t: 0.86, to: 'buyer', kind: 'data', label: 'Quotation at {buyerFob} FOB' },
  ],
  '3.0': [
    { t: 0.1, from: 'fact', kind: 'goods', label: 'Prototype sample and measurement check' },
    { t: 0.26, to: 'lab', kind: 'goods', label: 'Test requisition and specimen' },
    { t: 0.42, from: 'lab', kind: 'data', label: 'Test report', record: 'LR-5521 · pass' },
    { t: 0.58, to: 'buyer', kind: 'goods', label: 'Sample submission' },
    { t: 0.74, from: 'buyer', kind: 'control', label: 'Seal decision: approved', record: 'GS-24117 · gold seal' },
    { t: 0.9, rail: '9.0', kind: 'data', label: 'Approval routed by delegation band' },
  ],
  '4.0': [
    { t: 0.08, from: 'buyer', kind: 'data', label: 'Order confirmation', record: 'ORD-27-0418 · {qty} pcs' },
    { t: 0.22, rail: '8.0', kind: 'control', label: 'Gate 1: factory clearance requested', gate: { id: 0, state: 'hold' } },
    { t: 0.34, from: 'cert', kind: 'data', label: 'Audit report and certificate' },
    { t: 0.46, rail: '8.0', kind: 'control', label: 'Gate 1 cleared: factory approved', gate: { id: 0, state: 'clear' } },
    { t: 0.62, to: 'fact', kind: 'data', label: 'Purchase contract and capacity booking', record: 'SC/PC-0418' },
    { t: 0.78, to: 'supp', kind: 'data', label: 'Fabric booking {fabricM} m', record: 'FB-7731' },
    { t: 0.92, from: 'team', kind: 'control', label: 'Order approved by merchandising lead' },
  ],
  '5.0': [
    { t: 0.06, rail: '9.0', kind: 'data', label: 'Gold seal releases the cutting file', record: 'CF-24117 · spec pinned', coupling: true },
    { t: 0.2, from: 'supp', kind: 'goods', label: 'Fabric and trims delivered' },
    { t: 0.34, to: 'fact', kind: 'data', label: 'Cutting file and trim layout' },
    { t: 0.5, from: 'fact', kind: 'data', label: 'Production status: {halfQty} pcs sewn' },
    { t: 0.66, from: 'fact', kind: 'data', label: 'Inline inspection', record: 'QC-24117 · 2 minor findings' },
    { t: 0.86, from: 'fact', kind: 'control', label: 'Final inspection: pass', record: 'QC-24117 · final pass' },
  ],
  '6.0': [
    { t: 0.08, rail: '8.0', kind: 'control', label: 'Gate 2: shipment release check', gate: { id: 1, state: 'hold' } },
    { t: 0.2, rail: '8.0', kind: 'control', label: 'Gate 2 cleared: certificates valid', gate: { id: 1, state: 'clear' } },
    { t: 0.32, to: 'log', kind: 'data', label: 'Booking request and shipping instruction' },
    { t: 0.44, from: 'fact', kind: 'data', label: 'Packing list and factory invoice', record: 'PL-0418 · {cartons} cartons' },
    { t: 0.56, to: 'cust', kind: 'data', label: 'Export declaration' },
    { t: 0.68, from: 'log', kind: 'goods', label: 'Cargo handover, bill of lading', record: 'CH-0418 · sales month locked', lock: true },
    { t: 0.84, to: 'buyer', kind: 'data', label: 'Invoice and document set', record: 'INV-B-0418 · {value}' },
  ],
  '7.0': [
    { t: 0.12, to: 'bank', kind: 'data', label: 'Document presentation' },
    { t: 0.32, from: 'bank', kind: 'money', label: 'Credit advice' },
    { t: 0.52, from: 'buyer', kind: 'money', label: 'Payment realised {value}', record: 'RV-0418', cash: true },
    { t: 0.7, to: 'fact', kind: 'money', label: 'Factory paid {factValue}', record: 'FP-0418' },
    { t: 0.86, rail: '9.0', kind: 'data', label: 'Ledger row locked, margin reported', record: 'SL-0418' },
  ],
};

export type Severity = 'warning' | 'caution' | 'advisory';
export type Resolve = 'clear' | 'detour' | 'through';

export interface FaultOption {
  key: 'A' | 'B' | 'C';
  label: string;
  detail: string;
  costPct: number;    // direct cost, share of order value
  perPiece?: number;  // direct cost in dollars a piece, on top of costPct
  days: number;       // days to win back; the delivery date itself never moves
  conf: number;       // copilot confidence the option lands the order as planned
  resolve: Resolve;
  done: string;
}

export interface FaultDef {
  id: string;
  stage: StageId;
  at: number;
  partner: PartnerId;
  rail?: RailId;
  severity: Severity;
  code: string;          // crew alert text, the way an alert list shows it
  title: string;
  body: string;
  signals: string[];     // what the copilot read to find it
  gate?: 0 | 1;
  weight: number;        // likelihood in a random fault plan
  why: string;           // the reason behind the suggestion, next to its cost
  options: FaultOption[]; // empty for a notice: the order flies on
  notice?: string;       // what the copilot suggests when it only notifies
}

/* The buyer's target sits this far under the quoted price, in dollars a piece. */
export const TARGET_GAP = 0.12;

export const FAULTS: FaultDef[] = [
  {
    id: 'price', stage: '2.0', at: 0.62, partner: 'buyer', severity: 'caution', weight: 1,
    code: 'TARGET PRICE · MARGIN SQUEEZE',
    title: 'The buyer’s target price squeezes the margin',
    body: 'The buyer wants {targetFob} a piece against our {buyerFob}. The factory price is {factFob}.',
    signals: ['Cost sheet CS-24117', 'Mill price list, 3 quotes', 'Buyer target in enquiry'],
    why: 'Keeps the fabric spec and closes the whole gap.',
    options: [
      { key: 'A', label: 'Value-engineer the fabric', detail: 'Drop from 180 to 165 GSM. Buyer signs off the swatch.', costPct: 0.003, days: 2, conf: 93, resolve: 'clear', done: 'Fabric re-engineered to 165 GSM' },
      { key: 'B', label: 'Negotiate the FOB up', detail: 'Hold the spec and ask for the full $0.12 a piece.', costPct: 0, days: 1, conf: 82, resolve: 'detour', done: 'FOB renegotiated with the buyer' },
      { key: 'C', label: 'Accept the target price', detail: 'Win the order now and absorb the gap.', costPct: 0, perPiece: TARGET_GAP, days: 0, conf: 90, resolve: 'through', done: 'Target price accepted, margin absorbs the gap' },
    ],
  },
  {
    id: 'audit', stage: '4.0', at: 0.3, partner: 'cert', rail: '8.0', severity: 'warning', gate: 0, weight: 1.4,
    code: 'TNA HOLD · AUDIT EXPIRED',
    title: 'TNA: Factory clearance refused',
    body: "The factory's audit certificate expired 11 days ago. Compliance is holding the order at Gate 1.",
    signals: ['Factory compliance record', 'Audit certificate validity', 'Capacity of 3 cleared units'],
    why: 'A cleared unit has capacity now.',
    options: [
      { key: 'A', label: 'Move to a cleared factory', detail: 'A cleared unit has capacity, at a higher making charge.', costPct: 0.018, days: 2, conf: 93, resolve: 'detour', done: 'Order moved to a cleared factory' },
      { key: 'B', label: 'Expedite the audit and hold', detail: 'Keeps the making charge. The audit takes 9 days to win back.', costPct: 0.005, days: 9, conf: 78, resolve: 'clear', done: 'Audit expedited, lost days recovered' },
    ],
  },
  {
    id: 'mill', stage: '5.0', at: 0.16, partner: 'supp', severity: 'caution', weight: 1.2,
    code: 'MILL ETA SLIP +12 D',
    title: 'The mill delivery has slipped',
    body: 'The fabric mill moved its delivery out by 12 days. The cutting milestone is at risk.',
    signals: ['Fabric booking FB-7731', 'Mill dispatch notice', 'Cutting plan CF-24117'],
    why: 'Fabric arrives in time to cut.',
    options: [
      { key: 'A', label: 'Alternate mill, trims by air', detail: 'Needs the buyer’s approval, as the mill is nominated. Freight and fabric premium.', costPct: 0.026, days: 1, conf: 92, resolve: 'detour', done: 'Alternate mill engaged, trims by air' },
      { key: 'B', label: 'Wait for the original mill', detail: 'No premium, but all 12 days must be won back in production.', costPct: 0, days: 12, conf: 41, resolve: 'through', done: 'Waiting for the original mill, lost days recovered' },
    ],
  },
  {
    id: 'qc', stage: '5.0', at: 0.58, partner: 'fact', severity: 'caution', weight: 1,
    code: 'INLINE QC · DEFECT RATE 4.8%',
    title: 'Inline defects are climbing',
    body: 'Inline inspection found a 4.8% defect rate on line 3, against a 2.5% plan. Open seams on the side panel.',
    signals: ['Inline inspection QC-24117', 'Line 3 output, last 4 hours', 'Operator skill matrix'],
    why: 'Fixes the cause, not just the pieces.',
    options: [
      { key: 'A', label: 'Add a QC team, rework, find the root cause', detail: 'Two checkers on line 3, rework at the end of the line.', costPct: 0.004, days: 2, conf: 94, resolve: 'clear', done: 'QC team added, rework running, root cause under review' },
    ],
  },
  {
    id: 'port', stage: '6.0', at: 0.36, partner: 'log', severity: 'advisory', weight: 1,
    code: 'PORT CONGESTION · VESSEL ROLLED',
    title: 'The vessel was rolled',
    body: 'Port congestion rolled the booking to the next vessel, 6 days later.',
    signals: ['Booking confirmation', 'Port berth schedule', 'Two other carriers on the lane'],
    why: 'Avoids the 6-day wait.',
    options: [
      { key: 'A', label: 'Rebook on another carrier', detail: 'Space on a vessel leaving tomorrow, at higher freight.', costPct: 0.009, days: 1, conf: 93, resolve: 'detour', done: 'Rebooked on another carrier' },
    ],
  },
  {
    id: 'docs', stage: '7.0', at: 0.2, partner: 'bank', severity: 'warning', weight: 1.1,
    code: 'DOCS MISMATCH · BANK REJECT RISK',
    title: 'Documents will not pass the bank',
    body: 'The invoice does not agree with the packing list carton count. The bank will reject the set as it stands.',
    signals: ['Invoice INV-B-0418', 'Packing list PL-0418', 'Cargo handover CH-0418'],
    why: 'The fastest route to payment.',
    options: [
      { key: 'A', label: 'Correct and present today', detail: 'Relies on the carton count being right.', costPct: 0.0015, days: 0, conf: 92, resolve: 'clear', done: 'Documents corrected and presented' },
    ],
  },
  {
    id: 'fx', stage: '7.0', at: 0.42, partner: 'bank', severity: 'advisory', weight: 0.8,
    code: 'FX SWING · USD -2.1%',
    title: 'The dollar fell against the taka',
    body: 'The dollar fell 2.1% against the taka since the order. Cost lines in taka now cost more.',
    signals: ['Bank rate feed', 'Open cost lines in local currency', 'Forward rate quote'],
    why: '',
    options: [],
    notice: 'Renegotiate with the buyer?',
  },
];

export const FAULT_BY_ID: Record<string, FaultDef> = Object.fromEntries(FAULTS.map((f) => [f.id, f]));

export interface FaultPlan { id: string; label: string; faults: string[] | 'random' }
export const FAULT_PLANS: FaultPlan[] = [
  { id: 'random', label: 'Copilot finds them', faults: 'random' },
  { id: 'clean', label: 'Clean flight', faults: [] },
  { id: 'price', label: 'Price squeeze', faults: ['price'] },
  { id: 'audit', label: 'Factory not cleared', faults: ['audit'] },
  { id: 'mill', label: 'Material delay', faults: ['mill'] },
  { id: 'qc', label: 'Line defects', faults: ['qc'] },
  { id: 'port', label: 'Vessel rolled', faults: ['port'] },
  { id: 'docs', label: 'Bank documents', faults: ['docs'] },
  { id: 'fx', label: 'Dollar alert', faults: ['fx'] },
];

export const PACES = [
  { id: 'ECO', label: 'Eco', dayFactor: 1.12, speed: 0.86, costPctPerPacedStage: -0.0015, qcWeight: 0.6 },
  { id: 'CRZ', label: 'Cruise', dayFactor: 1, speed: 1, costPctPerPacedStage: 0, qcWeight: 1 },
  { id: 'MAX', label: 'Max', dayFactor: 0.86, speed: 1.2, costPctPerPacedStage: 0.0045, qcWeight: 1.8 },
] as const;
export type PaceIndex = 0 | 1 | 2;
export const RATES = [1, 2, 4] as const;
