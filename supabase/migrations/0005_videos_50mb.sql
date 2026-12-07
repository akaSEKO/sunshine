-- Sunshine · 0005: archivos más grandes para reels y carruseles (hasta 50 MB por archivo,
-- que es el máximo del plan gratuito de Supabase).
update storage.buckets set file_size_limit = 52428800, allowed_mime_types = null where id = 'media';
