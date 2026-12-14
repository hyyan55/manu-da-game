package com.hayyan.manuda.data;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;

import com.hayyan.manuda.R;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import okhttp3.Request;
import okhttp3.Response;

/**
 * صور الشخصيات: المضمّنة داخل APK أولاً (تظهر فوراً دون شبكة)،
 * ثم الشبكة عبر HTTPS مع ذاكرة مؤقتة وفك ترميز مُصغّر، وافتراضية عند الفشل.
 */
public final class ImageLoader {
    private static ImageLoader instance;

    private final Context appContext;
    private final ApiClient api;
    private final ExecutorService executor = Executors.newFixedThreadPool(3);
    private final Handler main = new Handler(Looper.getMainLooper());
    private final LruCache<String, Bitmap> cache = new LruCache<String, Bitmap>(24 * 1024) {
        @Override protected int sizeOf(String key, Bitmap value) {
            return Math.max(1, value.getByteCount() / 1024);
        }
    };
    private final Map<String, String> bundledPhotos = new HashMap<>();
    private final Map<String, Bitmap> genieCache = new HashMap<>();

    private ImageLoader(Context context, ApiClient api) {
        appContext = context.getApplicationContext();
        this.api = api;
        try (InputStream in = appContext.getAssets().open("photos-map.json")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            JSONObject map = new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
            java.util.Iterator<String> keys = map.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                bundledPhotos.put(key, map.optString(key));
            }
        } catch (Exception ignored) {
            // بلا خريطة مضمّنة تعمل الشبكة وحدها
        }
    }

    public static synchronized ImageLoader get(Context context, ApiClient api) {
        if (instance == null) instance = new ImageLoader(context, api);
        return instance;
    }

    /** تعبير الجنّي أو الشعار من الأصول المضمّنة، مفكوك مرة واحدة. */
    public Bitmap assetBitmap(String assetPath) {
        Bitmap cached = genieCache.get(assetPath);
        if (cached != null) return cached;
        try (InputStream in = appContext.getAssets().open(assetPath)) {
            Bitmap bitmap = BitmapFactory.decodeStream(in);
            if (bitmap != null) genieCache.put(assetPath, bitmap);
            return bitmap;
        } catch (Exception e) {
            return null;
        }
    }

    public void load(ImageView view, String url) {
        if (url == null || url.isEmpty() || url.endsWith("default-avatar.svg")) {
            view.setTag(null);
            view.setImageResource(R.drawable.ic_default_avatar);
            return;
        }
        String key = url;
        view.setTag(key);
        Bitmap cached = cache.get(key);
        if (cached != null) {
            view.setImageBitmap(cached);
            return;
        }
        view.setImageResource(R.drawable.ic_default_avatar);
        executor.execute(() -> {
            Bitmap bitmap = loadBitmap(url);
            if (bitmap != null) cache.put(key, bitmap);
            main.post(() -> {
                if (!key.equals(view.getTag())) return;
                if (bitmap != null) view.setImageBitmap(bitmap);
                else view.setImageResource(R.drawable.ic_default_avatar);
            });
        });
    }

    private Bitmap loadBitmap(String url) {
        String clean = url.split("[?#]")[0];
        String bundled = bundledPhotos.get(clean);
        if (bundled != null) {
            try (InputStream in = appContext.getAssets().open(bundled)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192]; int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                Bitmap bitmap = decodeSampled(out.toByteArray(), 640);
                if (bitmap != null) return bitmap;
            } catch (Exception ignored) {}
        }
        String absolute = api.absoluteUrl(url);
        if (!absolute.startsWith("https://")) return null;
        try (Response response = api.httpClient().newCall(
                new Request.Builder().url(absolute).get().build()).execute()) {
            if (!response.isSuccessful() || response.body() == null) return null;
            return decodeSampled(response.body().bytes(), 640);
        } catch (Exception e) {
            return null;
        }
    }

    static Bitmap decodeSampled(byte[] data, int maxSize) {
        if (data == null || data.length == 0) return null;
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
        int sample = 1;
        while (bounds.outWidth / (sample * 2) >= maxSize
                || bounds.outHeight / (sample * 2) >= maxSize) sample *= 2;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        return BitmapFactory.decodeByteArray(data, 0, data.length, options);
    }
}
