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

    public void load(ImageView view, String url) { load(view, url, null); }

    public void load(ImageView view, String url, String characterName) {
        boolean noUrl = url == null || url.isEmpty()
                || url.endsWith("default-avatar.svg");
        if (noUrl && (characterName == null
                || !bundledPhotos.containsKey("name:" + characterName))) {
            view.setTag(null);
            view.setImageResource(R.drawable.ic_default_avatar);
            return;
        }
        String key = (url == null ? "" : url) + "|" + characterName;
        view.setTag(key);
        Bitmap cached = cache.get(key);
        if (cached != null) {
            view.setImageBitmap(cached);
            return;
        }
        view.setImageResource(R.drawable.ic_default_avatar);
        executor.execute(() -> {
            Bitmap bitmap = loadBitmap(url, characterName);
            if (bitmap != null) cache.put(key, bitmap);
            main.post(() -> {
                if (!key.equals(view.getTag())) return;
                if (bitmap != null) view.setImageBitmap(bitmap);
                else view.setImageResource(R.drawable.ic_default_avatar);
            });
        });
    }

    private Bitmap bundledBitmap(String asset) {
        if (asset == null) return null;
        try (InputStream in = appContext.getAssets().open(asset)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return decodeSampled(out.toByteArray(), 640);
        } catch (Exception e) { return null; }
    }

    private Bitmap loadBitmap(String url, String characterName) {
        // 1) المضمّنة بنفس الرابط، 2) رابط القاعدة من الشبكة
        // (تطبيع http/مسافات/روابط نسبية + إعادة محاولة)،
        // 3) المضمّنة باسم الشخصية إن تغيّر الرابط أو فرغ في
        // القاعدة — صورة حقيقية دائماً لا افتراضية (البرهان
        // 2026-12-15 ظهر افتراضياً رغم وجود صورته).
        if (url != null && !url.isEmpty()) {
            Bitmap b = bundledBitmap(bundledPhotos.get(url.split("[?#]")[0]));
            if (b != null) return b;
            String absolute = normalize(url);
            if (absolute != null) {
                for (int attempt = 0; attempt < 2; attempt++) {
                    try (Response response = api.httpClient().newCall(
                            new Request.Builder().url(absolute).get()
                                    .header("User-Agent", "Mozilla/5.0 (Linux; Android 13) "
                                            + "AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36")
                                    .build()).execute()) {
                        if (response.isSuccessful() && response.body() != null) {
                            Bitmap net = decodeSampled(response.body().bytes(), 640);
                            if (net != null) return net;
                        }
                    } catch (Exception ignored) {}
                }
            }
        }
        if (characterName != null)
            return bundledBitmap(bundledPhotos.get("name:" + characterName));
        return null;
    }

    private String normalize(String url) {
        String u = url.trim().replace(" ", "%20");
        if (u.startsWith("//")) u = "https:" + u;
        else if (u.startsWith("http://")) u = "https://" + u.substring(7);
        else if (!u.startsWith("https://")) u = api.absoluteUrl(u);
        return u.startsWith("https://") ? u : null;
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
