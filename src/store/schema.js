// Tabs/tables per PLAN.md data model (+ sessions, handoffs, photo_estimates).
module.exports = {
  customers: ['phone', 'name', 'language_pref', 'default_address', 'zip', 'notes', 'created_at'],
  receivers: ['id', 'customer_phone', 'name', 'ghana_phone', 'city', 'area'],
  bookings: ['code', 'customer_phone', 'customer_name', 'receiver_id', 'receiver_city', 'pickup_address', 'zip', 'route_zone', 'pickup_date', 'pickup_window', 'quoted_total', 'paid_amount', 'payment_status', 'payment_method', 'container_id', 'current_status', 'has_photo_estimate', 'reminder_sent', 'created_at'],
  items: ['id', 'booking_code', 'type', 'qty', 'description', 'declared_value', 'label_qr_id'],
  containers: ['id', 'name', 'real', 'port', 'capacity', 'warehouse', 'cutoff_date', 'departure_date', 'vessel', 'eta_tema', 'status'],
  status_events: ['id', 'booking_code', 'container_id', 'status', 'timestamp', 'note', 'photo_url', 'sent_to_customer'],
  rates: ['item_type', 'destination_city', 'price', 'effective_from'],
  photo_estimates: ['id', 'customer_phone', 'booking_code', 'media_id', 'photo_url', 'suggested_items', 'suggested_total', 'source', 'status', 'reviewed_by', 'reviewed_at', 'created_at'],
  handoffs: ['id', 'customer_phone', 'customer_name', 'kind', 'media_id', 'status', 'created_at'],
};
