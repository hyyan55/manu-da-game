package com.hayyan.manuda.data;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * منطق عميل الجلسة الأصلي منقولاً إلى Java: سجل أحداث الجولة يبقى في
 * العميل، فإذا ضاعت الجلسة من السيرفر تُعاد على جلسة جديدة بنفس الترتيب
 * ثم تكمل من حيث توقف اللاعب، وفشل الشبكة العابر يُعاد مرة صامتة.
 * محرك الاحتمالات نفسه يبقى على السيرفر كما هو.
 */
public final class GameRepository {
    private static final Set<String> LOST_CODES = new HashSet<>(Arrays.asList(
            "session_not_found", "session_not_playing", "no_announcement", "nothing_to_undo"));
    private static final long RETRY_DELAY_MS = 700;

    private final ApiClient api;
    private final Handler main = new Handler(Looper.getMainLooper());
    private String sessionId;
    private final List<Event> events = new ArrayList<>();

    private static final class Event {
        final String type; final String answer;
        Event(String type, String answer) { this.type = type; this.answer = answer; }
    }

    public GameRepository(ApiClient api) { this.api = api; }
    public ApiClient api() { return api; }

    private interface StepCallback {
        void onStep(JSONObject step);
        void onError(ApiClient.ApiError error);
    }

    private void request(String path, JSONObject body, StepCallback callback) {
        request(path, body, true, callback);
    }

    private void request(String path, JSONObject body, boolean allowRetry, StepCallback callback) {
        api.post(path, body, new ApiClient.ResultCallback() {
            @Override public void onSuccess(JSONObject data) { callback.onStep(data); }
            @Override public void onError(ApiClient.ApiError error) {
                boolean transientError = error.connection
                        || error.status == 502 || error.status == 503 || error.status == 504;
                if (allowRetry && transientError) {
                    main.postDelayed(() -> request(path, body, false, callback), RETRY_DELAY_MS);
                } else {
                    callback.onError(error);
                }
            }
        });
    }

    private static boolean isLost(ApiClient.ApiError error) {
        return error != null && LOST_CODES.contains(error.code);
    }

    private void newSession(StepCallback callback) {
        request("/api/sessions", new JSONObject(), new StepCallback() {
            @Override public void onStep(JSONObject step) {
                sessionId = step.optString("sessionId", null);
                callback.onStep(step);
            }
            @Override public void onError(ApiClient.ApiError e) { callback.onError(e); }
        });
    }

    private interface ReplayCallback {
        void onReplay(JSONObject step, int applied, boolean truncated);
        void onError(ApiClient.ApiError error);
    }

    private void replay(List<Event> history, ReplayCallback callback) {
        newSession(new StepCallback() {
            @Override public void onStep(JSONObject step) { applyNext(step, 0); }
            @Override public void onError(ApiClient.ApiError e) { callback.onError(e); }

            private void applyNext(JSONObject step, int index) {
                if (index >= history.size()) {
                    callback.onReplay(step, index, false);
                    return;
                }
                Event ev = history.get(index);
                String type = step.optString("type");
                if ("announce".equals(type) && "reject".equals(ev.type)) {
                    request("/api/sessions/" + sessionId + "/reject-announce", new JSONObject(),
                            wrap(index));
                } else if ("question".equals(type) && "answer".equals(ev.type)) {
                    request("/api/sessions/" + sessionId + "/answer", answerBody(ev.answer),
                            wrap(index));
                } else if ("question".equals(type) && "reject".equals(ev.type)) {
                    applyNext(step, index + 1);
                } else {
                    callback.onReplay(step, index, true);
                }
            }

            private StepCallback wrap(int index) {
                return new StepCallback() {
                    @Override public void onStep(JSONObject step) { applyNext(step, index + 1); }
                    @Override public void onError(ApiClient.ApiError e) { callback.onError(e); }
                };
            }
        });
    }

    private static JSONObject answerBody(String answer) {
        JSONObject body = new JSONObject();
        try { body.put("answer", answer); } catch (JSONException ignored) {}
        return body;
    }

    public void start(ApiClient.ResultCallback callback) {
        events.clear();
        newSession(wrap(callback));
    }

    public void answer(String value, ApiClient.ResultCallback callback) {
        request("/api/sessions/" + sessionId + "/answer", answerBody(value), new StepCallback() {
            @Override public void onStep(JSONObject step) {
                events.add(new Event("answer", value));
                callback.onSuccess(step);
            }
            @Override public void onError(ApiClient.ApiError error) {
                if (!isLost(error)) { callback.onError(error); return; }
                replay(new ArrayList<>(events), new ReplayCallback() {
                    @Override public void onReplay(JSONObject step, int applied, boolean truncated) {
                        trimEvents(applied);
                        if (truncated || !"question".equals(step.optString("type"))) {
                            callback.onSuccess(step);
                            return;
                        }
                        request("/api/sessions/" + sessionId + "/answer", answerBody(value),
                                new StepCallback() {
                                    @Override public void onStep(JSONObject next) {
                                        events.add(new Event("answer", value));
                                        callback.onSuccess(next);
                                    }
                                    @Override public void onError(ApiClient.ApiError e) {
                                        callback.onError(e);
                                    }
                                });
                    }
                    @Override public void onError(ApiClient.ApiError e) { callback.onError(e); }
                });
            }
        });
    }

    public void undo(ApiClient.ResultCallback callback) {
        request("/api/sessions/" + sessionId + "/undo", new JSONObject(), new StepCallback() {
            @Override public void onStep(JSONObject step) {
                popLastAnswer();
                callback.onSuccess(step);
            }
            @Override public void onError(ApiClient.ApiError error) {
                if (!isLost(error)) { callback.onError(error); return; }
                List<Event> history = withoutLastAnswer(events);
                replay(history, new ReplayCallback() {
                    @Override public void onReplay(JSONObject step, int applied, boolean truncated) {
                        events.clear();
                        events.addAll(history.subList(0, Math.min(applied, history.size())));
                        callback.onSuccess(step);
                    }
                    @Override public void onError(ApiClient.ApiError e) { callback.onError(e); }
                });
            }
        });
    }

    public void rejectAnnounce(ApiClient.ResultCallback callback) {
        request("/api/sessions/" + sessionId + "/reject-announce", new JSONObject(),
                new StepCallback() {
                    @Override public void onStep(JSONObject step) {
                        events.add(new Event("reject", null));
                        callback.onSuccess(step);
                    }
                    @Override public void onError(ApiClient.ApiError error) {
                        if (!isLost(error)) { callback.onError(error); return; }
                        replay(new ArrayList<>(events), new ReplayCallback() {
                            @Override public void onReplay(JSONObject step, int applied,
                                                           boolean truncated) {
                                trimEvents(applied);
                                if (truncated || !"announce".equals(step.optString("type"))) {
                                    callback.onSuccess(step);
                                    return;
                                }
                                request("/api/sessions/" + sessionId + "/reject-announce",
                                        new JSONObject(), new StepCallback() {
                                            @Override public void onStep(JSONObject next) {
                                                events.add(new Event("reject", null));
                                                callback.onSuccess(next);
                                            }
                                            @Override public void onError(ApiClient.ApiError e) {
                                                callback.onError(e);
                                            }
                                        });
                            }
                            @Override public void onError(ApiClient.ApiError e) {
                                callback.onError(e);
                            }
                        });
                    }
                });
    }

    public void confirmAnnounce(ApiClient.ResultCallback callback) {
        request("/api/sessions/" + sessionId + "/confirm-announce", new JSONObject(),
                new StepCallback() {
                    @Override public void onStep(JSONObject step) { callback.onSuccess(step); }
                    @Override public void onError(ApiClient.ApiError error) {
                        if (!isLost(error)) { callback.onError(error); return; }
                        JSONObject done = new JSONObject();
                        try {
                            done.put("ok", true);
                            done.put("type", "confirmed");
                            done.put("recovered", true);
                        } catch (JSONException ignored) {}
                        callback.onSuccess(done);
                    }
                });
    }

    public void learn(String name, ApiClient.ResultCallback callback) {
        JSONObject body = new JSONObject();
        try { body.put("name", name); } catch (JSONException ignored) {}
        // التعلم فعل آمن لإعادة المحاولة عند عودة الاتصال، مع إعادة صامتة واحدة
        request("/api/learn", body, wrap(callback));
    }

    private StepCallback wrap(ApiClient.ResultCallback callback) {
        return new StepCallback() {
            @Override public void onStep(JSONObject step) { callback.onSuccess(step); }
            @Override public void onError(ApiClient.ApiError e) { callback.onError(e); }
        };
    }

    private void trimEvents(int applied) {
        while (events.size() > applied) events.remove(events.size() - 1);
    }

    private void popLastAnswer() {
        for (int i = events.size() - 1; i >= 0; i--) {
            if ("answer".equals(events.get(i).type)) { events.remove(i); return; }
        }
    }

    private static List<Event> withoutLastAnswer(List<Event> history) {
        List<Event> copy = new ArrayList<>(history);
        for (int i = copy.size() - 1; i >= 0; i--) {
            if ("answer".equals(copy.get(i).type)) { copy.remove(i); break; }
        }
        return copy;
    }
}
