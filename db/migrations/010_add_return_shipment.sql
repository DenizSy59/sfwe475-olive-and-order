-- How the customer sent the items back. All three are filled in together, or none.
ALTER TABLE return_requests
  ADD COLUMN carrier         TEXT,
  ADD COLUMN tracking_number TEXT,
  ADD COLUMN shipped_at      TIMESTAMPTZ;

ALTER TABLE return_requests
  ADD CONSTRAINT return_requests_shipment_check
  CHECK (num_nulls(carrier, tracking_number, shipped_at) IN (0, 3));
