package com.hayyan.manuda.data;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;

import com.hayyan.manuda.BuildConfig;

import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.Cookie;
import okhttp3.CookieJar;
import okhttp3.HttpUrl;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/** عميل API الحالي كما هو: نفس المسارات والمصادقة بالكوكي وJSON، HTTPS فقط. */
public final class ApiClient {
    public static final String OFFLINE_MESSAGE =
            "لا يوجد اتصال بالإنترنت، شغّل الشبكة وجرّب تاني";
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");

    public interface ResultCallback {
        void onSuccess(JSONObject data);
        void onError(ApiError error);
    }

    public static final class ApiError extends Exception {
        public final int status;
        public final String code;
        public final String serverMessage;
        public final boolean connection;

        ApiError(int status, String code, String serverMessage, boolean connection) {
            super(serverMessage == null || serverMessage.isEmpty() ? code : serverMessage);
            this.status = status;
            this.code = code == null ? "" : code;
            this.serverMessage = serverMessage == null ? "" : serverMessage;
            this.connection = connection;
        }

        public String displayMessage(String fallback) {
            if (connection) return OFFLINE_MESSAGE;
            if (!serverMessage.isEmpty()) return serverMessage;
            return fallback == null || fallback.isEmpty() ? "حصلت مشكلة، جرّب تاني" : fallback;
        }
    }

    private final Context appContext;
    private final OkHttpClient client;
    private final String baseUrl;

    public ApiClient(Context context) {
        this(context, BuildConfig.API_BASE_URL);
    }

    ApiClient(Context context, String baseUrl) {
        appContext = context.getApplicationContext();
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        client = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(45, TimeUnit.SECONDS)
                .writeTimeout(30, TimeUnit.SECONDS)
                .callTimeout(60, TimeUnit.SECONDS)
                .cookieJar(new PersistentCookieJar(appContext))
                .build();
    }

    public OkHttpClient httpClient() { return client; }
    public String baseUrl() { return baseUrl; }

    public String absoluteUrl(String pathOrUrl) {
        if (pathOrUrl == null || pathOrUrl.isEmpty()) return pathOrUrl;
        if (pathOrUrl.startsWith("https://")) return pathOrUrl;
        if (pathOrUrl.startsWith("/")) return baseUrl + pathOrUrl;
        return baseUrl + "/" + pathOrUrl;
    }

    public boolean isOnline() {
        ConnectivityManager cm = (ConnectivityManager)
                appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                Network network = cm.getActiveNetwork();
                if (network == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            }
            android.net.NetworkInfo info = cm.getActiveNetworkInfo();
            return info != null && info.isConnected();
        } catch (Exception e) {
            return true;
        }
    }

    public void get(String path, ResultCallback callback) {
        execute(new Request.Builder().url(baseUrl + path).get()
                .header("Accept", "application/json").build(), callback);
    }

    public void post(String path, JSONObject body, ResultCallback callback) {
        RequestBody requestBody = RequestBody.create(
                body == null ? "{}" : body.toString(), JSON);
        execute(new Request.Builder().url(baseUrl + path).post(requestBody)
                .header("Accept", "application/json").build(), callback);
    }

    private void execute(Request request, ResultCallback callback) {
        if (!isOnline()) {
            callback.onError(new ApiError(0, "network", "", true));
            return;
        }
        client.newCall(request).enqueue(new Callback() {
            @Override public void onFailure(Call call, IOException e) {
                callback.onError(new ApiError(0, "network", "", true));
            }

            @Override public void onResponse(Call call, Response response) {
                int status = response.code();
                String text;
                try {
                    text = response.body() == null ? "" : response.body().string();
                } catch (IOException e) {
                    callback.onError(new ApiError(0, "network", "", true));
                    return;
                }
                JSONObject data;
                try {
                    data = text == null || text.trim().isEmpty()
                            ? new JSONObject() : new JSONObject(text);
                } catch (Exception e) {
                    data = new JSONObject();
                }
                if (response.isSuccessful()) {
                    callback.onSuccess(data);
                    return;
                }
                String code = data.optString("error", "");
                String message = data.optString("message", "");
                boolean connection = status == 502 || status == 504
                        || (status == 503 && code.isEmpty() && message.isEmpty());
                callback.onError(new ApiError(status, code, message, connection));
            }
        });
    }

    /** كوكي جلسة الأدمن محفوظة في تخزين التطبيق الخاص، لا كلمة سر محفوظة. */
    private static final class PersistentCookieJar implements CookieJar {
        private final SharedPreferences prefs;

        PersistentCookieJar(Context context) {
            prefs = context.getSharedPreferences("manuda_cookies", Context.MODE_PRIVATE);
        }

        @Override public synchronized void saveFromResponse(HttpUrl url, List<Cookie> cookies) {
            Set<String> stored = new HashSet<>(prefs.getStringSet("cookies", new HashSet<>()));
            for (Cookie cookie : cookies) {
                java.util.Iterator<String> it = stored.iterator();
                while (it.hasNext()) {
                    if (it.next().startsWith(cookie.name() + "=")) it.remove();
                }
                if (cookie.expiresAt() > System.currentTimeMillis()) {
                    stored.add(cookie.name() + "=" + cookie.value()
                            + "; domain=" + cookie.domain() + "; path=" + cookie.path()
                            + "; expires=" + cookie.expiresAt()
                            + (cookie.secure() ? "; secure" : "")
                            + (cookie.httpOnly() ? "; httponly" : ""));
                }
            }
            prefs.edit().putStringSet("cookies", stored).apply();
        }

        @Override public synchronized List<Cookie> loadForRequest(HttpUrl url) {
            List<Cookie> out = new ArrayList<>();
            Set<String> stored = prefs.getStringSet("cookies", new HashSet<>());
            for (String value : stored) {
                Cookie cookie = Cookie.parse(url, value);
                if (cookie != null && cookie.matches(url)
                        && cookie.expiresAt() > System.currentTimeMillis()) out.add(cookie);
            }
            return out;
        }
    }
}
