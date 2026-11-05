-- Run outside a transaction block; PostgreSQL disallows concurrent index creation inside one.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_category_slug
    ON products(category_slug);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_items_sales_gin
    ON orders USING GIN (items jsonb_path_ops)
    WHERE status IN ('Processing', 'Delivered');
