// lib/resources.js — registry of all editable resources for the admin console.
//
// Each entry: { table, label, group, pk, columns:[{name,label,type,required,readOnly,options}], displayCol, searchCols, csv }
// type ∈ text | textarea | number | int | bool | date | enum | id

const R = (key, opts) => ({ key, pk: 'id', ...opts });

const RESOURCES = {
  // ── Commercial / CRM ──
  brands: R('brands', {
    table: 'brands', label: 'Brands', group: 'Commercial',
    displayCol: 'name', searchCols: ['name','category','country','contact_name','contact_email'],
    csv: true,
    columns: [
      { name: 'id',            label: 'ID',         type: 'id',   readOnly: true },
      { name: 'name',          label: 'Name',       type: 'text', required: true },
      { name: 'category',      label: 'Category',   type: 'text' },
      { name: 'country',       label: 'Country',    type: 'text' },
      { name: 'contact_name',  label: 'Contact',    type: 'text' },
      { name: 'contact_email', label: 'Email',      type: 'text' },
      { name: 'notes',         label: 'Notes',      type: 'textarea' },
      { name: 'tier',          label: 'Tier',       type: 'int' },
      { name: 'status',        label: 'Status',     type: 'enum', options: ['prospect','negotiating','active','won','lost','archived'] },
    ],
  }),
  deals: R('deals', {
    table: 'deals', label: 'Deals', group: 'Commercial',
    displayCol: 'title', searchCols: ['title','platform','deal_type','status'],
    columns: [
      { name: 'id',           label: 'ID',          type: 'id', readOnly: true },
      { name: 'brand_id',     label: 'Brand ID',    type: 'text' },
      { name: 'title',        label: 'Title',       type: 'text', required: true },
      { name: 'platform',     label: 'Platform',    type: 'text' },
      { name: 'deal_type',    label: 'Type',        type: 'text' },
      { name: 'split_type',   label: 'Split',       type: 'enum', options: ['4060','6040','100'] },
      { name: 'total_value',  label: 'Total Value', type: 'number' },
      { name: 'currency',     label: 'Currency',    type: 'text' },
      { name: 'start_date',   label: 'Start',       type: 'date' },
      { name: 'end_date',     label: 'End',         type: 'date' },
      { name: 'renewal_date', label: 'Renewal',     type: 'date' },
      { name: 'status',       label: 'Status',      type: 'enum', options: ['negotiating','signed','active','completed','lost','archived'] },
      { name: 'contract_url', label: 'Contract URL',type: 'text' },
      { name: 'notes',        label: 'Notes',       type: 'textarea' },
    ],
  }),
  deliverables: R('deliverables', {
    table: 'deliverables', label: 'Deliverables', group: 'Commercial',
    displayCol: 'content_type', searchCols: ['platform','content_type','status','post_url'],
    columns: [
      { name: 'id',               label: 'ID',          type: 'id', readOnly: true },
      { name: 'deal_id',          label: 'Deal ID',     type: 'text' },
      { name: 'player_entity_id', label: 'Player',      type: 'text' },
      { name: 'platform',         label: 'Platform',    type: 'text' },
      { name: 'content_type',     label: 'Content Type',type: 'text' },
      { name: 'due_date',         label: 'Due',         type: 'date' },
      { name: 'status',           label: 'Status',      type: 'enum', options: ['pending','in_progress','complete','cancelled'] },
      { name: 'post_url',         label: 'Post URL',    type: 'text' },
      { name: 'views',            label: 'Views',       type: 'int' },
      { name: 'engagement_rate',  label: 'Eng. Rate',   type: 'number' },
      { name: 'completed_at',     label: 'Completed',   type: 'date' },
      { name: 'notes',            label: 'Notes',       type: 'textarea' },
    ],
  }),
  payments: R('payments', {
    table: 'payments', label: 'Payments', group: 'Commercial',
    displayCol: 'invoice_number', searchCols: ['invoice_number','status','currency'],
    columns: [
      { name: 'id',              label: 'ID',          type: 'id', readOnly: true },
      { name: 'deal_id',         label: 'Deal ID',     type: 'text' },
      { name: 'amount',          label: 'Amount',      type: 'number', required: true },
      { name: 'currency',        label: 'Currency',    type: 'text' },
      { name: 'due_date',        label: 'Due',         type: 'date' },
      { name: 'invoice_number',  label: 'Invoice #',   type: 'text' },
      { name: 'status',          label: 'Status',      type: 'enum', options: ['invoiced','paid','overdue','cancelled'] },
      { name: 'paid_date',       label: 'Paid Date',   type: 'date' },
      { name: 'amount_received', label: 'Received',    type: 'number' },
      { name: 'notes',           label: 'Notes',       type: 'textarea' },
    ],
  }),
  revenue_obligations: R('revenue_obligations', {
    table: 'revenue_obligations', label: 'Revenue Obligations', group: 'Commercial',
    displayCol: 'entity_id', searchCols: ['entity_id','entity_type','status'],
    columns: [
      { name: 'id',          label: 'ID',          type: 'id', readOnly: true },
      { name: 'payment_id',  label: 'Payment ID',  type: 'text' },
      { name: 'entity_id',   label: 'Entity ID',   type: 'text', required: true },
      { name: 'entity_type', label: 'Entity Type', type: 'text' },
      { name: 'split',       label: 'Split',       type: 'number' },
      { name: 'amount_owed', label: 'Amount Owed', type: 'number' },
      { name: 'status',      label: 'Status',      type: 'enum', options: ['pending','paid','cancelled'] },
      { name: 'paid_date',   label: 'Paid Date',   type: 'date' },
      { name: 'notes',       label: 'Notes',       type: 'textarea' },
    ],
  }),

  // ── Dashboard content ──
  dashboard_entities: R('dashboard_entities', {
    table: 'dashboard_entities', label: 'Entities (Players/Coach/Club)', group: 'Dashboard',
    displayCol: 'name', searchCols: ['name','type','tier','pos','flag'],
    csv: true,
    columns: [
      { name: 'id',         label: 'ID',         type: 'text', required: true, readOnly: true },
      { name: 'name',       label: 'Name',       type: 'text', required: true },
      { name: 'type',       label: 'Type',       type: 'enum', options: ['player','coach','club','staff'] },
      { name: 'tier',       label: 'Tier',       type: 'text' },
      { name: 'flag',       label: 'Flag',       type: 'text' },
      { name: 'pos',        label: 'Position',   type: 'text' },
      { name: 'ig',         label: 'IG Followers',type: 'int' },
      { name: 'target',     label: 'Target',     type: 'int' },
      { name: 'stretch',    label: 'Stretch',    type: 'int' },
      { name: 'rev_y1',     label: 'Revenue Y1', type: 'number' },
      { name: 'active',     label: 'Active',     type: 'bool' },
      { name: 'archived',   label: 'Archived',   type: 'bool' },
      { name: 'photo',      label: 'Photo URL',  type: 'text' },
      { name: 'avatar_bg',  label: 'Avatar BG',  type: 'text' },
      { name: 'initials',   label: 'Initials',   type: 'text' },
      { name: 'sort_order', label: 'Sort',       type: 'int' },
    ],
  }),
  content_posts: R('content_posts', {
    table: 'content_posts', label: 'Content Posts', group: 'Dashboard',
    displayCol: 'title', searchCols: ['title','platform','player'],
    csv: true,
    columns: [
      { name: 'id',         label: 'ID',       type: 'id', readOnly: true },
      { name: 'platform',   label: 'Platform', type: 'text' },
      { name: 'title',      label: 'Title',    type: 'text', required: true },
      { name: 'views',      label: 'Views',    type: 'text' },
      { name: 'likes',      label: 'Likes',    type: 'text' },
      { name: 'comments',   label: 'Comments', type: 'text' },
      { name: 'shares',     label: 'Shares',   type: 'text' },
      { name: 'eng',        label: 'Eng %',    type: 'number' },
      { name: 'player',     label: 'Player',   type: 'text' },
      { name: 'sort_order', label: 'Sort',     type: 'int' },
    ],
  }),
  dashboard_platforms: R('dashboard_platforms', {
    table: 'dashboard_platforms', label: 'Platform Metrics', group: 'Dashboard',
    pk: 'code', displayCol: 'label', searchCols: ['code','label'],
    csv: true,
    columns: [
      { name: 'code',           label: 'Code',  type: 'text', required: true, readOnly: true },
      { name: 'label',          label: 'Label', type: 'text', required: true },
      { name: 'icon',           label: 'Icon',  type: 'text' },
      { name: 'accent',         label: 'Accent',type: 'text' },
      { name: 'y1_base',        label: 'Y1 Base',  type: 'number' },
      { name: 'y1_ytd',         label: 'Y1 YTD',   type: 'number' },
      { name: 'y1_str',         label: 'Y1 Stretch',type: 'number' },
      { name: 'y2_base',        label: 'Y2 Base',  type: 'number' },
      { name: 'followers_base', label: 'Followers Base', type: 'text' },
      { name: 'followers_curr', label: 'Followers Curr', type: 'text' },
      { name: 'followers_str',  label: 'Followers Str',  type: 'text' },
      { name: 'eng_base',       label: 'Eng Base', type: 'text' },
      { name: 'eng_curr',       label: 'Eng Curr', type: 'text' },
      { name: 'eng_str',        label: 'Eng Str',  type: 'text' },
      { name: 'reach_base',     label: 'Reach Base', type: 'text' },
      { name: 'reach_curr',     label: 'Reach Curr', type: 'text' },
      { name: 'reach_str',      label: 'Reach Str',  type: 'text' },
      { name: 'china_base',     label: 'China Base', type: 'text' },
      { name: 'china_curr',     label: 'China Curr', type: 'text' },
      { name: 'china_str',      label: 'China Str',  type: 'text' },
      { name: 'sort_order',     label: 'Sort',  type: 'int' },
    ],
  }),
  revenue_streams: R('revenue_streams', {
    table: 'revenue_streams', label: 'Revenue Streams', group: 'Dashboard',
    displayCol: 'label', searchCols: ['label','platforms'],
    columns: [
      { name: 'id',         label: 'ID',     type: 'id', readOnly: true },
      { name: 'label',      label: 'Label',  type: 'text', required: true },
      { name: 'platforms',  label: 'Platforms (csv)', type: 'text' },
      { name: 'base',       label: 'Base',   type: 'number' },
      { name: 'ytd',        label: 'YTD',    type: 'number' },
      { name: 'str',        label: 'Stretch',type: 'number' },
      { name: 'y2',         label: 'Y2',     type: 'number' },
      { name: 'sort_order', label: 'Sort',   type: 'int' },
    ],
  }),
  creator_programs: R('creator_programs', {
    table: 'creator_programs', label: 'Creator Programs', group: 'Dashboard',
    displayCol: 'program', searchCols: ['platform','program','rate'],
    columns: [
      { name: 'id',         label: 'ID',       type: 'id', readOnly: true },
      { name: 'platform',   label: 'Platform', type: 'text' },
      { name: 'program',    label: 'Program',  type: 'text', required: true },
      { name: 'rate',       label: 'Rate',     type: 'text' },
      { name: 'base_mo',    label: 'Base / Mo',type: 'number' },
      { name: 'base_yr',    label: 'Base / Yr',type: 'number' },
      { name: 'ytd',        label: 'YTD',      type: 'number' },
      { name: 'str_yr',     label: 'Stretch',  type: 'number' },
      { name: 'sort_order', label: 'Sort',     type: 'int' },
    ],
  }),
  commerce_drops: R('commerce_drops', {
    table: 'commerce_drops', label: 'Commerce Drops', group: 'Dashboard',
    displayCol: 'name', searchCols: ['name','month','plat'],
    columns: [
      { name: 'id',         label: 'ID',     type: 'id', readOnly: true },
      { name: 'n',          label: '#',      type: 'int' },
      { name: 'name',       label: 'Name',   type: 'text', required: true },
      { name: 'month',      label: 'Month',  type: 'text' },
      { name: 'plat',       label: 'Platform',type: 'text' },
      { name: 'base',       label: 'Base',   type: 'number' },
      { name: 'ytd',        label: 'YTD',    type: 'number' },
      { name: 'str',        label: 'Stretch',type: 'number' },
      { name: 'sort_order', label: 'Sort',   type: 'int' },
    ],
  }),
  sponsor_deals: R('sponsor_deals', {
    table: 'sponsor_deals', label: 'Sponsor Deals (dashboard)', group: 'Dashboard',
    displayCol: 'name', searchCols: ['name','platforms'],
    columns: [
      { name: 'id',         label: 'ID',    type: 'id', readOnly: true },
      { name: 'name',       label: 'Name',  type: 'text', required: true },
      { name: 'platforms',  label: 'Platforms (csv)', type: 'text' },
      { name: 'base',       label: 'Base',  type: 'number' },
      { name: 'ytd',        label: 'YTD',   type: 'number' },
      { name: 'str',        label: 'Stretch',type: 'number' },
      { name: 'y2',         label: 'Y2',    type: 'number' },
      { name: 'sort_order', label: 'Sort',  type: 'int' },
    ],
  }),
  fan_token_kpis: R('fan_token_kpis', {
    table: 'fan_token_kpis', label: 'Fan Token KPIs', group: 'Dashboard',
    displayCol: 'label', searchCols: ['label','section'],
    columns: [
      { name: 'id',         label: 'ID',      type: 'id', readOnly: true },
      { name: 'section',    label: 'Section', type: 'text' },
      { name: 'label',      label: 'Label',   type: 'text', required: true },
      { name: 'base',       label: 'Base',    type: 'text' },
      { name: 'curr',       label: 'Current', type: 'text' },
      { name: 'curr_sub',   label: 'Curr Sub',type: 'text' },
      { name: 'str',        label: 'Stretch', type: 'text' },
      { name: 'accent',     label: 'Accent',  type: 'text' },
      { name: 'base_lbl',   label: 'Base Lbl',type: 'text' },
      { name: 'curr_lbl',   label: 'Curr Lbl',type: 'text' },
      { name: 'str_lbl',    label: 'Str Lbl', type: 'text' },
      { name: 'sort_order', label: 'Sort',    type: 'int' },
    ],
  }),
  kpi_targets: R('kpi_targets', {
    table: 'kpi_targets', label: 'KPI Targets', group: 'Dashboard',
    pk: 'key', displayCol: 'label', searchCols: ['key','label'],
    columns: [
      { name: 'key',        label: 'Key',     type: 'text', required: true, readOnly: true },
      { name: 'label',      label: 'Label',   type: 'text', required: true },
      { name: 'base_val',   label: 'Base',    type: 'text' },
      { name: 'curr_val',   label: 'Current', type: 'text' },
      { name: 'str_val',    label: 'Stretch', type: 'text' },
      { name: 'base_lbl',   label: 'Base Lbl',type: 'text' },
      { name: 'curr_lbl',   label: 'Curr Lbl',type: 'text' },
      { name: 'str_lbl',    label: 'Str Lbl', type: 'text' },
      { name: 'accent',     label: 'Accent',  type: 'text' },
      { name: 'sort_order', label: 'Sort',    type: 'int' },
    ],
  }),
  china_platforms: R('china_platforms', {
    table: 'china_platforms', label: 'China Platforms', group: 'Dashboard',
    displayCol: 'name', searchCols: ['name','priority','model'],
    columns: [
      { name: 'id',           label: 'ID',       type: 'id', readOnly: true },
      { name: 'name',         label: 'Name',     type: 'text', required: true },
      { name: 'mau',          label: 'MAU',      type: 'text' },
      { name: 'base',         label: 'Base',     type: 'text' },
      { name: 'curr',         label: 'Current',  type: 'text' },
      { name: 'str',          label: 'Stretch',  type: 'text' },
      { name: 'model',        label: 'Model',    type: 'text' },
      { name: 'priority',     label: 'Priority', type: 'text' },
      { name: 'priority_tag', label: 'Pri Tag',  type: 'text' },
      { name: 'curr_class',   label: 'Curr Cls', type: 'text' },
      { name: 'sort_order',   label: 'Sort',     type: 'int' },
    ],
  }),
  risks: R('risks', {
    table: 'risks', label: 'Risks', group: 'Dashboard',
    displayCol: 'title', searchCols: ['title','level','descr'],
    columns: [
      { name: 'id',         label: 'ID',    type: 'id', readOnly: true },
      { name: 'level',      label: 'Level', type: 'enum', options: ['high','medium','low'] },
      { name: 'title',      label: 'Title', type: 'text', required: true },
      { name: 'descr',      label: 'Description', type: 'textarea' },
      { name: 'sort_order', label: 'Sort',  type: 'int' },
    ],
  }),
  sensitivity_params: R('sensitivity_params', {
    table: 'sensitivity_params', label: 'Sensitivity Inputs', group: 'Dashboard',
    pk: 'key', displayCol: 'label', searchCols: ['key','label'],
    columns: [
      { name: 'key',             label: 'Key',          type: 'text', required: true, readOnly: true },
      { name: 'initial_value',   label: 'Initial',      type: 'int' },
      { name: 'base_revenue',    label: 'Base Revenue', type: 'number' },
      { name: 'label',           label: 'Label',        type: 'text' },
      { name: 'sub_label',       label: 'Sub Label',    type: 'text' },
      { name: 'result_template', label: 'Result Template', type: 'textarea' },
      { name: 'sort_order',      label: 'Sort',         type: 'int' },
    ],
  }),
  workflows: R('workflows', {
    table: 'workflows', label: 'DAIS Workflows', group: 'Dashboard',
    displayCol: 'title', searchCols: ['title','owner','pillar','phase','num'],
    columns: [
      { name: 'id',         label: 'ID',     type: 'id', readOnly: true },
      { name: 'num',        label: 'Number', type: 'text' },
      { name: 'title',      label: 'Title',  type: 'text', required: true },
      { name: 'owner',      label: 'Owner',  type: 'text' },
      { name: 'pillar',     label: 'Pillar', type: 'text' },
      { name: 'phase',      label: 'Phase',  type: 'text' },
      { name: 'cost',       label: 'Cost',   type: 'number' },
      { name: 'descr',      label: 'Description', type: 'textarea' },
      { name: 'plats',      label: 'Platforms (csv)', type: 'text' },
      { name: 'flag',       label: 'Flag',   type: 'bool' },
      { name: 'flag_note',  label: 'Flag Note', type: 'textarea' },
      { name: 'sort_order', label: 'Sort',   type: 'int' },
    ],
  }),
  content_benchmarks: R('content_benchmarks', {
    table: 'content_benchmarks', label: 'Content Benchmarks', group: 'Dashboard',
    displayCol: 'type', searchCols: ['type','plat'],
    columns: [
      { name: 'id',         label: 'ID',    type: 'id', readOnly: true },
      { name: 'type',       label: 'Type',  type: 'text' },
      { name: 'plat',       label: 'Platform', type: 'text' },
      { name: 'base',       label: 'Base',  type: 'text' },
      { name: 'curr',       label: 'Current', type: 'text' },
      { name: 'str',        label: 'Stretch', type: 'text' },
      { name: 'rev',        label: 'Revenue', type: 'text' },
      { name: 'sort_order', label: 'Sort',  type: 'int' },
    ],
  }),
  revshare_rows: R('revshare_rows', {
    table: 'revshare_rows', label: 'Revshare Rows', group: 'Dashboard',
    displayCol: 'entity', searchCols: ['entity','tier','deal','plat'],
    columns: [
      { name: 'id',          label: 'ID',     type: 'id', readOnly: true },
      { name: 'entity',      label: 'Entity', type: 'text' },
      { name: 'tier',        label: 'Tier',   type: 'text' },
      { name: 'deal',        label: 'Deal',   type: 'text' },
      { name: 'plat',        label: 'Platform', type: 'text' },
      { name: 'split',       label: 'Split',  type: 'text' },
      { name: 'eg',          label: 'EG',     type: 'text' },
      { name: 'cg',          label: 'CG',     type: 'text' },
      { name: 'annual',      label: 'Annual', type: 'text' },
      { name: 'paid',        label: 'Paid',   type: 'text' },
      { name: 'outstanding', label: 'Outstanding', type: 'text' },
      { name: 'sort_order',  label: 'Sort',   type: 'int' },
    ],
  }),

  // ── External sync (read-mostly; refs editable, snapshots are agent output) ──
  entity_external_refs: R('entity_external_refs', {
    table: 'entity_external_refs', label: 'External ID Mappings', group: 'Sync',
    displayCol: 'external_id', searchCols: ['entity_id','provider','external_id'],
    columns: [
      { name: 'id',               label: 'ID',            type: 'id', readOnly: true },
      { name: 'entity_id',        label: 'Entity ID',     type: 'text', required: true },
      { name: 'provider',         label: 'Provider',      type: 'text', required: true },
      { name: 'external_id',      label: 'External ID',   type: 'text', required: true },
      { name: 'external_url',     label: 'External URL',  type: 'text' },
      { name: 'verified',         label: 'Verified',      type: 'bool' },
      { name: 'last_verified_at', label: 'Verified At',   type: 'text', readOnly: true },
      { name: 'last_synced_at',   label: 'Last Synced',   type: 'text', readOnly: true },
      { name: 'last_error',       label: 'Last Error',    type: 'textarea', readOnly: true },
    ],
  }),
  player_stats_snapshots: R('player_stats_snapshots', {
    table: 'player_stats_snapshots', label: 'Player Stats — Snapshots', group: 'Sync',
    displayCol: 'entity_id', searchCols: ['entity_id','provider','season'],
    columns: [
      { name: 'id',               label: 'ID',         type: 'id', readOnly: true },
      { name: 'entity_id',        label: 'Entity ID',  type: 'text', readOnly: true },
      { name: 'provider',         label: 'Provider',   type: 'text', readOnly: true },
      { name: 'season',           label: 'Season',     type: 'text', readOnly: true },
      { name: 'captured_at',      label: 'Captured',   type: 'text', readOnly: true },
      { name: 'appearances',      label: 'Apps',       type: 'int',  readOnly: true },
      { name: 'minutes',          label: 'Minutes',    type: 'int',  readOnly: true },
      { name: 'goals',            label: 'Goals',      type: 'int',  readOnly: true },
      { name: 'assists',          label: 'Assists',    type: 'int',  readOnly: true },
      { name: 'yellow_cards',     label: 'Yellow',     type: 'int',  readOnly: true },
      { name: 'red_cards',        label: 'Red',        type: 'int',  readOnly: true },
      { name: 'rating',           label: 'Rating',     type: 'number', readOnly: true },
      { name: 'market_value_eur', label: 'Market € ',  type: 'number', readOnly: true },
      { name: 'injury_status',    label: 'Injury',     type: 'text', readOnly: true },
    ],
  }),
  player_social_snapshots: R('player_social_snapshots', {
    table: 'player_social_snapshots', label: 'Player Social — Snapshots', group: 'Sync',
    displayCol: 'entity_id', searchCols: ['entity_id','platform','handle'],
    columns: [
      { name: 'id',              label: 'ID',         type: 'id',   readOnly: true },
      { name: 'entity_id',       label: 'Entity ID',  type: 'text', readOnly: true },
      { name: 'platform',        label: 'Platform',   type: 'text', readOnly: true },
      { name: 'handle',          label: 'Handle',     type: 'text', readOnly: true },
      { name: 'captured_at',     label: 'Captured',   type: 'text', readOnly: true },
      { name: 'followers',       label: 'Followers',  type: 'int',  readOnly: true },
      { name: 'engagement_rate', label: 'Eng. Rate',  type: 'number', readOnly: true },
      { name: 'delta_30d',       label: '30d Δ',      type: 'int',  readOnly: true },
      { name: 'provider',        label: 'Provider',   type: 'text', readOnly: true },
    ],
  }),
};

// Editor role: cannot touch users; everything else they can. (User management is admin-only.)
function canAccessResource(role, resourceKey) {
  if (!RESOURCES[resourceKey]) return false;
  return ['admin', 'editor', 'viewer'].includes(role);
}
function canWriteResource(role, resourceKey) {
  if (role === 'viewer') return false;
  return canAccessResource(role, resourceKey);
}

function getResource(key) { return RESOURCES[key] || null; }

function listResources() {
  return Object.entries(RESOURCES).map(([key, r]) => ({
    key, label: r.label, group: r.group, csv: !!r.csv,
  }));
}

// Coerce form value → SQL value based on column type
function coerce(col, raw) {
  if (raw === undefined || raw === null || raw === '') {
    return col.required ? raw : null;
  }
  switch (col.type) {
    case 'int':    { const n = parseInt(raw, 10); return isNaN(n) ? null : n; }
    case 'number': { const n = parseFloat(raw);   return isNaN(n) ? null : n; }
    case 'bool':   return raw === true || raw === 1 || raw === '1' || raw === 'true' ? 1 : 0;
    default:       return String(raw);
  }
}

// Validate & build sanitized payload
function buildPayload(resource, body, { isCreate } = {}) {
  const out = {};
  const errors = [];
  for (const col of resource.columns) {
    if (col.readOnly && !isCreate) continue;
    if (col.readOnly && isCreate && !(col.name in body)) continue; // server-side id allowed
    if (!(col.name in body)) continue;
    const v = coerce(col, body[col.name]);
    if (col.required && (v === null || v === '' || v === undefined)) {
      errors.push(`${col.name} is required`);
    }
    if (col.type === 'enum' && v !== null && col.options && !col.options.includes(v)) {
      errors.push(`${col.name} must be one of: ${col.options.join(',')}`);
    }
    out[col.name] = v;
  }
  return { payload: out, errors };
}

module.exports = { RESOURCES, getResource, listResources, canAccessResource, canWriteResource, buildPayload };
