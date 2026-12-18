package com.hayyan.manuda.ui;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.widget.TextViewCompat;
import androidx.lifecycle.ViewModelProvider;

import com.hayyan.manuda.R;
import com.hayyan.manuda.ads.AdsManager;
import com.hayyan.manuda.data.ApiClient;
import com.hayyan.manuda.data.GameRepository;
import com.hayyan.manuda.data.ImageLoader;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * شاشة اللعب Native بالكامل (Java + XML + Material)، بلا أي واجهة ويب.
 * قواعد اللعبة كما هي: لا ذاكرة/ثقة ظاهرة، إعلان بصيغة خبر، تعابير
 * مستقرة طوال السؤال والغضب عند «لا»، ورسالة إنترنت واضحة.
 */
public final class MainActivity extends AppCompatActivity {
    private GameViewModel vm;
    private ApiClient api;
    private ImageLoader images;
    private AdsManager ads;

    private ImageView genieImage;
    private View speechWrap;
    private TextView speechText;
    private View sceneRow;
    private View questionGhostRow;
    private View questionBox;
    private TextView questionNumber;
    private TextView questionText;
    private ProgressBar questionProgress;
    private View startPanel;
    private View questionPanel;
    private View announcePanel;
    private View giveUpPanel;
    private ImageView announcePhoto;
    private TextView announceText;
    private TextView announceField;
    private View announceActions;
    private View againButton;
    private TextView learnNameInput;
    private TextView learnMessage;
    private View errorBar;
    private TextView errorText;
    private Button errorRetryButton;
    private final List<Button> answerButtons = new ArrayList<>();
    private final List<View> allButtons = new ArrayList<>();

    private Runnable lastFailedAction;
    private boolean lastFailedAutoRetry;
    private ConnectivityManager.NetworkCallback networkCallback;
    private ObjectAnimator floatAnimator;

    private static String speechFor(String mood) {
        switch (mood) {
            case "thinking": return "خليني أفكّر…";
            case "unsure": return "ما عارف؟ طيب، سؤال تاني";
            case "happy": return "عرفتها!";
            case "sad": return "غلبتني… علّمني كانت منو";
            case "sorry": return "طيب، خليني أكمّل…";
            case "angry": return "لا؟ طيب، خليني أفكّر أكتر…";
            default: return "حبابك، فكّر في شخصية";
        }
    }

    private static String faceFor(String mood) {
        switch (mood) {
            case "thinking": case "sorry": return "thinking";
            case "happy": return "happy";
            case "unsure": case "sad": return "puzzled";
            case "angry": return "angry";
            default: return "welcome";
        }
    }

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        // targetSdk 35 يفرض edge-to-edge: بلا حشوة شريط التنقل ينزلق
        // البانر تحته فلا يظهر منه إلا شريط أبيض كما في لقطات المستخدم.
        // الحاوية ترتفع بمقدار الشريط فيجلس البانر فوقه مباشرة مرئياً.
        // مساحة بسيطة من الأعلى للتناسق: حشوة شريط الحالة فوق
        // حشوة التخطيط حتى لا يلتصق العنوان بأعلى الشاشة.
        View rootView = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, insets) -> {
            int top = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top;
            v.setPadding(0, top, 0, 0);
            return insets;
        });
        View bannerBox = findViewById(R.id.bannerContainer);
        float density0 = getResources().getDisplayMetrics().density;
        ViewCompat.setOnApplyWindowInsetsListener(bannerBox, (v, insets) -> {
            int nav = insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom;
            v.setPadding(0, 0, 0, nav);
            ViewGroup.LayoutParams lp = v.getLayoutParams();
            lp.height = Math.round(100 * density0) + nav;
            v.setLayoutParams(lp);
            return insets;
        });
        vm = new ViewModelProvider(this).get(GameViewModel.class);
        api = new ApiClient(this);
        if (vm.repository == null) vm.repository = new GameRepository(api);
        images = ImageLoader.get(this, api);
        bindViews();
        wireActions();
        loadCharacterCount();
        checkAnnouncement();
        ads = new AdsManager(this);
        ads.attachBanner(findViewById(R.id.bannerContainer));
        watchNetwork();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (!"start".equals(vm.screen)) {
                    vm.screen = "start";
                    setMood("welcome");
                    show("start");
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
        if (vm.currentStep != null && !"start".equals(vm.screen)) {
            render(vm.currentStep);
            if (vm.confirmed) {
                announceActions.setVisibility(View.GONE);
                againButton.setVisibility(View.VISIBLE);
            }
        } else {
            setMood("welcome");
            show("start");
        }
    }

    // رسالة المستخدمين مرة واحدة: تُجلب من السيرفر عند الفتح وتظهر إن لم
    // يرَ هذا الجهاز معرّفها؛ «موافق» يحفظ المعرّف في SharedPreferences
    // فلا تظهر ثانية، ورسالة جديدة من الإدارة بمعرّف جديد تظهر مرة واحدة.
    // أي رسالة مستقبلية تُرسل من لوحة الإدارة بلا تحديث للتطبيق.
    private boolean announcementChecked;
    private void checkAnnouncement() {
        if (announcementChecked) return;
        announcementChecked = true;
        api.get("/api/announcement", new ApiClient.ResultCallback() {
            @Override public void onSuccess(JSONObject data) {
                JSONObject a = data.optJSONObject("announcement");
                if (a == null) return;
                String id = a.optString("id", "");
                String text = a.optString("text", "");
                if (id.isEmpty() || text.isEmpty()) return;
                SharedPreferences prefs =
                        getSharedPreferences("manu_announcements", Context.MODE_PRIVATE);
                if (id.equals(prefs.getString("seen_id", ""))) return;
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    new AlertDialog.Builder(MainActivity.this)
                            .setMessage(text)
                            .setCancelable(false)
                            .setPositiveButton("موافق", (dialog, which) ->
                                    prefs.edit().putString("seen_id", id).apply())
                            .show();
                });
            }
            @Override public void onError(ApiClient.ApiError error) {
                // بلا شبكة: لا رسالة ولا خطأ، تظهر في فتح لاحق
            }
        });
    }


    // عدد الشخصيات الحقيقي من السيرفر، والرقم المكتوب في التخطيط احتياطي عند فشل الشبكة
    private void loadCharacterCount() {
        TextView hint = findViewById(R.id.hintCount);
        if (hint == null || api == null) return;
        api.get("/api/health", new ApiClient.ResultCallback() {
            @Override public void onSuccess(JSONObject data) {
                int n = data.optInt("characters", 0);
                if (n <= 0) return;
                StringBuilder arabic = new StringBuilder();
                for (char c : String.valueOf(n).toCharArray()) {
                    arabic.append(c >= '0' && c <= '9' ? (char) ('\u0660' + (c - '0')) : c);
                }
                runOnUiThread(() -> hint.setText(arabic + " شخصية سودانية بصورها"));
            }
            @Override public void onError(ApiClient.ApiError error) { /* يبقى الاحتياطي */ }
        });
    }

    private void bindViews() {
        ImageView logo = findViewById(R.id.logoImage);
        Bitmap logoBitmap = images.assetBitmap("genie/logo.png");
        if (logoBitmap != null) logo.setImageBitmap(logoBitmap);
        genieImage = findViewById(R.id.genieImage);
        speechWrap = findViewById(R.id.speechWrap);
        speechText = findViewById(R.id.speechText);
        sceneRow = findViewById(R.id.sceneRow);
        questionGhostRow = findViewById(R.id.questionGhostRow);
        questionBox = findViewById(R.id.questionBoxWrap);
        ImageView footerLogo = findViewById(R.id.footerLogo);
        if (logoBitmap != null) footerLogo.setImageBitmap(logoBitmap);
        // تحميل التعابير الخمسة مسبقاً كما في الموقع حتى لا يتأخر التبديل
        for (String face : new String[]{"welcome", "thinking", "happy", "puzzled", "angry"}) {
            images.assetBitmap("genie/char-" + face + ".png");
        }
        questionNumber = findViewById(R.id.questionNumber);
        questionText = findViewById(R.id.questionText);
        questionProgress = findViewById(R.id.questionProgress);
        startPanel = findViewById(R.id.startPanel);
        questionPanel = findViewById(R.id.questionPanel);
        announcePanel = findViewById(R.id.announcePanel);
        giveUpPanel = findViewById(R.id.giveUpPanel);
        announcePhoto = findViewById(R.id.announcePhoto);
        announceText = findViewById(R.id.announceText);
        announceField = findViewById(R.id.announceField);
        announceActions = findViewById(R.id.announceActions);
        againButton = findViewById(R.id.againButton);
        learnNameInput = findViewById(R.id.learnNameInput);
        learnMessage = findViewById(R.id.learnMessage);
        errorBar = findViewById(R.id.errorBar);
        errorText = findViewById(R.id.errorText);
        errorRetryButton = findViewById(R.id.errorRetryButton);
        int[] answerIds = {R.id.answerYes, R.id.answerNo, R.id.answerDontKnow,
                R.id.answerProbablyYes, R.id.answerProbablyNo};
        String[] answerValues = {"yes", "no", "dont_know", "probably_yes", "probably_no"};
        for (int i = 0; i < answerIds.length; i++) {
            Button button = findViewById(answerIds[i]);
            button.setTag(answerValues[i]);
            answerButtons.add(button);
            allButtons.add(button);
        }
        int[] buttonIds = {R.id.startButton, R.id.aboutButton,
                R.id.undoButton, R.id.restartButton, R.id.correctButton, R.id.wrongButton,
                R.id.againButton, R.id.learnButton, R.id.again2Button};
        for (int id : buttonIds) allButtons.add(findViewById(id));
        // طفو هادئ للجنّي كما في الموقع: ‎-6dp‎ في دورة 4.5 ثانية ذهاباً وإياباً
        float floatPx = -6f * getResources().getDisplayMetrics().density;
        floatAnimator = ObjectAnimator.ofFloat(genieImage, "translationY", 0f, floatPx);
        floatAnimator.setDuration(2250);
        floatAnimator.setRepeatMode(ValueAnimator.REVERSE);
        floatAnimator.setRepeatCount(ValueAnimator.INFINITE);
        floatAnimator.start();
    }

    private void wireActions() {
        findViewById(R.id.startButton).setOnClickListener(v -> guard(this::startGame, true));
        findViewById(R.id.againButton).setOnClickListener(v -> guard(this::playAgain, true));
        findViewById(R.id.again2Button).setOnClickListener(v -> guard(this::playAgain, true));
        findViewById(R.id.restartButton).setOnClickListener(v -> guard(this::startGame, true));
        findViewById(R.id.aboutButton).setOnClickListener(v ->
                startActivity(new Intent(this, AboutActivity.class)));
        for (Button button : answerButtons) {
            button.setOnClickListener(v -> {
                if (vm.busy) return;
                String answer = (String) button.getTag();
                for (Button b : answerButtons) b.setSelected(b == button);
                guard(() -> {
                    if ("dont_know".equals(answer)) setMood("unsure");
                    else if ("no".equals(answer) || "probably_no".equals(answer)) setMood("angry");
                    else setMood("thinking");
                    vm.repository.answer(answer, stepCallback());
                }, false);
            });
        }
        findViewById(R.id.undoButton).setOnClickListener(v -> guard(() -> {
            setMood("thinking");
            vm.repository.undo(stepCallback());
        }, false));
        findViewById(R.id.correctButton).setOnClickListener(v -> guard(() ->
                vm.repository.confirmAnnounce(new ApiClient.ResultCallback() {
                    @Override public void onSuccess(JSONObject data) {
                        runOnUiThread(() -> {
                            finishBusy();
                            vm.confirmed = true;
                            announceActions.setVisibility(View.GONE);
                            againButton.setVisibility(View.VISIBLE);
                            setMood("happy");
                        });
                    }
                    @Override public void onError(ApiClient.ApiError error) {
                        failOnUi(error, "حصلت مشكلة، جرّب تاني");
                    }
                }), false));
        findViewById(R.id.wrongButton).setOnClickListener(v -> guard(() -> {
            setMood("sorry");
            vm.repository.rejectAnnounce(new ApiClient.ResultCallback() {
                @Override public void onSuccess(JSONObject step) {
                    runOnUiThread(() -> {
                        finishBusy();
                        render(step);
                        if ("question".equals(step.optString("type"))) setMood("sorry");
                    });
                }
                @Override public void onError(ApiClient.ApiError error) {
                    failOnUi(error, "حصلت مشكلة، جرّب تاني");
                }
            });
        }, false));
        findViewById(R.id.learnButton).setOnClickListener(v -> guard(() -> {
            String name = learnNameInput.getText().toString().trim();
            if (name.isEmpty()) {
                finishBusy();
                showError("اكتب الاسم أولاً", null);
                return;
            }
            vm.repository.learn(name, new ApiClient.ResultCallback() {
                @Override public void onSuccess(JSONObject data) {
                    runOnUiThread(() -> {
                        finishBusy();
                        learnMessage.setText(data.optString("message"));
                    });
                }
                @Override public void onError(ApiClient.ApiError error) {
                    failOnUi(error, "حصلت مشكلة، جرّب تاني");
                }
            });
        }, true));
        errorRetryButton.setOnClickListener(v -> {
            if (lastFailedAction != null) guard(lastFailedAction, lastFailedAutoRetry);
        });
    }

    private ApiClient.ResultCallback stepCallback() {
        return new ApiClient.ResultCallback() {
            @Override public void onSuccess(JSONObject step) {
                runOnUiThread(() -> {
                    finishBusy();
                    render(step);
                });
            }
            @Override public void onError(ApiClient.ApiError error) {
                failOnUi(error, "حصلت مشكلة، جرّب تاني");
            }
        };
    }

    // «العب تاني»: البيني المنبثق أولاً بمؤقته وX، وبعد إغلاقه
    // تبدأ جولة جديدة فوراً؛ بلا ملء تبدأ مباشرة بلا تعليق
    private void playAgain() {
        ads.roundFinished(this::startGame);
    }

    private void startGame() {
        vm.confirmed = false;
        setMood("thinking");
        vm.repository.start(stepCallback());
    }

    private void guard(Runnable action, boolean autoRetryOnOnline) {
        if (vm.busy) return;
        vm.busy = true;
        setButtonsEnabled(false);
        lastFailedAction = action;
        lastFailedAutoRetry = autoRetryOnOnline;
        action.run();
    }

    private void finishBusy() {
        vm.busy = false;
        lastFailedAction = null;
        lastFailedAutoRetry = false;
        setButtonsEnabled(true);
    }

    private void setButtonsEnabled(boolean enabled) {
        for (View button : allButtons) button.setEnabled(enabled);
    }

    private void failOnUi(ApiClient.ApiError error, String fallback) {
        runOnUiThread(() -> {
            vm.busy = false;
            setButtonsEnabled(true);
            showError(error.displayMessage(fallback), lastFailedAction);
            if (error.connection) setMood("unsure");
        });
    }

    private void showError(String message, Runnable retry) {
        if (message == null || message.isEmpty()) {
            errorBar.setVisibility(View.GONE);
            return;
        }
        errorText.setText(message);
        errorRetryButton.setVisibility(retry == null ? View.GONE : View.VISIBLE);
        errorBar.setVisibility(View.VISIBLE);
    }

    private void render(JSONObject step) {
        vm.currentStep = step;
        showError("", null);
        for (Button b : answerButtons) b.setSelected(false);
        String type = step.optString("type");
        if ("question".equals(type)) {
            int number = step.optInt("questionNumber", 1);
            questionNumber.setText(String.valueOf(number));
            questionProgress.setProgress(Math.min(100, Math.max(3, number * 100 / 40)));
            String text = step.optString("text");
            questionText.setText(text);
            int len = text.length();
            questionText.setTextSize(len <= 30 ? 21 : len <= 48 ? 19 : len <= 64 ? 17.5f : 16); // كامل بلا قص: الصندوق بعرض الشاشة
            // «ما عارف» مثل «لا»: حيرة ثابتة طوال السؤال التالي، لا تُمسح عند العرض
            if (!"sorry".equals(vm.mood) && !"angry".equals(vm.mood)
                    && !"unsure".equals(vm.mood)) setMood("thinking");
            show("question");
        } else if ("announce".equals(type)) {
            JSONObject character = step.optJSONObject("character");
            announceText.setText(step.optString("message"));
            announceField.setText(character == null ? "" : character.optString("field"));
            String photo = character == null || character.isNull("photoUrl")
                    ? null : character.optString("photoUrl", null);
            images.load(announcePhoto, photo,
                    character == null ? null : character.optString("name", null));
            // «صح!» و«غلط، كمّل» بجانب الشخصية دائماً قبل التأكيد
            announceActions.setVisibility(View.VISIBLE);
            findViewById(R.id.correctButton).setVisibility(View.VISIBLE);
            findViewById(R.id.wrongButton).setVisibility(View.VISIBLE);
            againButton.setVisibility(View.GONE);
            vm.confirmed = false;
            setMood("happy");
            show("announce");
        } else if ("give_up".equals(type)) {
            learnMessage.setText("");
            learnNameInput.setText("");
            setMood("sad");
            show("giveup");
        }
    }

    private void show(String screen) {
        vm.screen = screen;
        startPanel.setVisibility("start".equals(screen) ? View.VISIBLE : View.GONE);
        questionPanel.setVisibility("question".equals(screen) ? View.VISIBLE : View.GONE);
        questionGhostRow.setVisibility("question".equals(screen) ? View.VISIBLE : View.GONE);
        announcePanel.setVisibility("announce".equals(screen) ? View.VISIBLE : View.GONE);
        giveUpPanel.setVisibility("giveup".equals(screen) ? View.VISIBLE : View.GONE);
        boolean question = "question".equals(screen);
        boolean start = "start".equals(screen);
        float density = getResources().getDisplayMetrics().density;
        float widthDp = getResources().getDisplayMetrics().widthPixels / density;
        float heightDp = getResources().getDisplayMetrics().heightPixels / density;
        // مقاسات الجنّي لكل شاشة كما في الموقع، مع قاعدتي الشاشات الضيقة
        // (max-width: 380px) والقصيرة (max-height: 700px) بنفس ترتيب CSS:
        // قاعدة القصيرة تأتي أخيراً فتغلب عند اجتماعهما.
        int genieWDp = start ? 166 : question ? 152 : 132;
        int genieHDp = start ? 320 : question ? 293 : 254;
        float titleSp = start ? 43 : 34;
        int photoWDp = 196, photoHDp = 168, answerHDp = 50, qboxMinDp = 78;
        if (widthDp <= 380) {
            genieWDp = start ? 148 : question ? 130 : 112;
            genieHDp = start ? 285 : question ? 251 : 216;
            if (start) titleSp = 37.5f;
        }
        if (heightDp <= 700) {
            genieWDp = start ? 138 : question ? 134 : 108;
            genieHDp = start ? 266 : question ? 258 : 208;
            if (start) titleSp = 37;
            photoWDp = 168; photoHDp = 144; answerHDp = 46; qboxMinDp = 72;
        }
        setSizeDp(genieImage, genieWDp, genieHDp, density);
        setSizeDp(announcePhoto, photoWDp, photoHDp, density);
        for (Button b : answerButtons) setSizeDp(b, -1, answerHDp, density);
        findViewById(R.id.questionBox).setMinimumHeight(Math.round(qboxMinDp * density));
        // زر العب بعرض min(280, 86%) كما في الموقع، وزر الإعدادات بنفس العرض
        int playWDp = Math.min(280, Math.round((widthDp - 28) * 0.86f));
        setSizeDp(findViewById(R.id.startButton), playWDp, -1, density);
        setSizeDp(findViewById(R.id.aboutButton), playWDp, -1, density);
        ((TextView) findViewById(R.id.startLead)).setTextSize(heightDp <= 700 ? 15.5f : 17);
        // عنوان الموقع سطر واحد دائماً: أكبر في البداية وأصغر بعدها،
        // ويتقلص تلقائياً بدل الانكسار على سطرين في الشاشات الضيقة
        TextViewCompat.setAutoSizeTextTypeUniformWithConfiguration(
                (TextView) findViewById(R.id.titleText),
                26, Math.round(titleSp), 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        questionBox.setVisibility(question ? View.VISIBLE : View.GONE);
        speechWrap.setVisibility(question ? View.GONE : View.VISIBLE);
        // فقاعة البداية بلا هوامش ووسط الجنّي؛ في الإعلان/غلبتني هوامش 6/10
        ViewGroup.MarginLayoutParams speechLp =
                (ViewGroup.MarginLayoutParams) speechWrap.getLayoutParams();
        speechLp.topMargin = start ? 0 : Math.round(6 * density);
        speechLp.bottomMargin = start ? 0 : Math.round(10 * density);
        speechWrap.setLayoutParams(speechLp);
        speechText.setTextSize(start ? 17 : 18);
        // فجوة المشهد: 12 تحت صندوق السؤال، و8 في باقي الشاشات
        ViewGroup.MarginLayoutParams sceneLp =
                (ViewGroup.MarginLayoutParams) sceneRow.getLayoutParams();
        sceneLp.topMargin = Math.round((question ? 12 : 8) * density);
        sceneRow.setLayoutParams(sceneLp);
        // الجنّي وسطاً في البداية والسؤال، وأعلى المشهد في الإعلان/غلبتني
        android.widget.LinearLayout.LayoutParams genieLp =
                (android.widget.LinearLayout.LayoutParams) genieImage.getLayoutParams();
        genieLp.gravity = (start || question) ? Gravity.CENTER_VERTICAL : Gravity.TOP;
        genieImage.setLayoutParams(genieLp);
        // صعود اللوحة كما في الموقع (rise ‏.3s) وصورة الإعلان تكبر (pop ‏.45s)
        View panel = start ? startPanel : question ? questionPanel
                : "announce".equals(screen) ? announcePanel : giveUpPanel;
        panel.setAlpha(0f);
        panel.setTranslationY(10 * density);
        panel.animate().alpha(1f).translationY(0f).setDuration(300).start();
        if ("announce".equals(screen)) {
            announcePhoto.setScaleX(0.8f);
            announcePhoto.setScaleY(0.8f);
            announcePhoto.animate().scaleX(1f).scaleY(1f).setDuration(450).start();
        }
    }

    private static void setSizeDp(View view, int widthDp, int heightDp, float density) {
        ViewGroup.LayoutParams lp = view.getLayoutParams();
        boolean changed = false;
        if (widthDp > 0 && lp.width != Math.round(widthDp * density)) {
            lp.width = Math.round(widthDp * density); changed = true;
        }
        if (heightDp > 0 && lp.height != Math.round(heightDp * density)) {
            lp.height = Math.round(heightDp * density); changed = true;
        }
        if (changed) view.setLayoutParams(lp);
    }

    /** جنّي واحد فقط: تبديل فوري للصورة بلا طبقة تحتية ولا وجه شبحي. */
    private void setMood(String mood) {
        vm.mood = mood;
        speechText.setText(speechFor(mood));
        Bitmap next = images.assetBitmap("genie/char-" + faceFor(mood) + ".png");
        if (next == null) return;
        genieImage.animate().cancel();
        genieImage.setAlpha(1f);
        genieImage.setImageBitmap(next);
    }

    private void watchNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override public void onLost(Network network) {
                runOnUiThread(() -> {
                    if (!api.isOnline()) {
                        setMood("unsure");
                        showError(ApiClient.OFFLINE_MESSAGE, lastFailedAction);
                    }
                });
            }

            @Override public void onAvailable(Network network) {
                runOnUiThread(() -> {
                    if (lastFailedAction != null && lastFailedAutoRetry && !vm.busy) {
                        guard(lastFailedAction, true);
                    } else if (lastFailedAction == null) {
                        showError("", null);
                    }
                });
            }
        };
        try {
            NetworkRequest request = new NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build();
            cm.registerNetworkCallback(request, networkCallback);
        } catch (Exception ignored) {}
        if (!api.isOnline()) {
            setMood("unsure");
            showError(ApiClient.OFFLINE_MESSAGE, null);
        }
    }

    @Override protected void onPause() {
        super.onPause();
        if (ads != null) ads.pause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (ads != null) ads.resume();
    }

    @Override protected void onDestroy() {
        if (floatAnimator != null) floatAnimator.cancel();
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm != null && networkCallback != null) {
            try { cm.unregisterNetworkCallback(networkCallback); } catch (Exception ignored) {}
        }
        if (ads != null) ads.destroy();
        super.onDestroy();
    }
}
