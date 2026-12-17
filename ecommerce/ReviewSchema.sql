CREATE TABLE public.review (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    member_id INTEGER NOT NULL
        REFERENCES public.member(id),

    product_id INTEGER NOT NULL
        REFERENCES public.product(id),

    rating INTEGER NOT NULL
        CHECK (rating BETWEEN 1 AND 5),

    review_text TEXT NOT NULL
        CHECK (LENGTH(TRIM(review_text)) > 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_member_product_review
        UNIQUE (member_id, product_id)
);  


-- Create a review for a completed purchase
CREATE OR REPLACE FUNCTION public.create_review(
    p_member_id INTEGER,
    p_product_id INTEGER,
    p_rating INTEGER,
    p_review_text TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_review_id INTEGER;
BEGIN
    -- Validate member and product identifiers
    IF p_member_id IS NULL OR p_product_id IS NULL THEN
        RAISE EXCEPTION 'Member and product are required';
    END IF;

    -- Validate rating
    IF p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5 THEN
        RAISE EXCEPTION 'Rating must be between 1 and 5';
    END IF;

    -- Validate review text
    IF p_review_text IS NULL
       OR p_review_text !~ '[^[:space:]]' THEN
        RAISE EXCEPTION 'Review text cannot be empty';
    END IF;

    -- Verify that the member has completed a purchase
    IF NOT EXISTS (
        SELECT 1
        FROM public.sale_order so
        JOIN public.sale_order_item soi
            ON so.id = soi.sale_order_id
        WHERE so.member_id = p_member_id
          AND soi.product_id = p_product_id
          AND so.status = 'COMPLETED'
    ) THEN
        RAISE EXCEPTION
            'You can only review products from completed orders';
    END IF;

    -- Insert the review
    INSERT INTO public.review (
        member_id,
        product_id,
        rating,
        review_text
    )
    VALUES (
        p_member_id,
        p_product_id,
        p_rating,
        TRIM(p_review_text)
    )
    RETURNING id INTO v_review_id;

    RETURN v_review_id;

EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION
            'You have already reviewed this product';
END;
$$;

-- Retrieve the member's own reviews, or all reviews for a selected product.
-- can_edit is computed from the verified member ID supplied by the backend.
CREATE OR REPLACE FUNCTION public.get_reviews(
    p_member_id INTEGER,
    p_product_id INTEGER DEFAULT NULL
)
RETURNS TABLE (
    id INTEGER,
    product_id INTEGER,
    product_name VARCHAR,
    member_username VARCHAR,
    rating INTEGER,
    review_text TEXT,
    created_at TEXT,
    updated_at TEXT,
    can_edit BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
    SELECT r.id, r.product_id, p.name, m.username, r.rating, r.review_text,
           r.created_at::text, r.updated_at::text,
           r.member_id = p_member_id
    FROM public.review r
    JOIN public.product p ON p.id = r.product_id
    JOIN public.member m ON m.id = r.member_id
    WHERE (p_product_id IS NULL AND r.member_id = p_member_id)
       OR (p_product_id IS NOT NULL AND r.product_id = p_product_id)
    ORDER BY r.updated_at DESC, r.id DESC;
$$;

-- Only the owner may change the rating/text. Product and member stay fixed.
CREATE OR REPLACE FUNCTION public.update_review(
    p_member_id INTEGER,
    p_review_id INTEGER,
    p_rating INTEGER,
    p_review_text TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_review_id INTEGER;
BEGIN
    IF p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5 THEN
        RAISE EXCEPTION 'Rating must be between 1 and 5';
    END IF;

    IF p_review_text IS NULL OR p_review_text !~ '[^[:space:]]' THEN
        RAISE EXCEPTION 'Review text cannot be empty';
    END IF;

    -- Check ownership in the UPDATE itself, so another member cannot edit it.
    UPDATE public.review
    SET rating = p_rating,
        review_text = TRIM(p_review_text),
        updated_at = NOW()
    WHERE id = p_review_id AND member_id = p_member_id
    RETURNING id INTO v_review_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Review not found or you do not own it.'
            USING ERRCODE = 'P0002';
    END IF;

    RETURN v_review_id;
END;
$$;
