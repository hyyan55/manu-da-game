package com.hayyan.manuda.ui;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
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
    private ImageView genieUnder;
    private TextView speechText;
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
        vm = new ViewModelProvider(this).get(GameViewModel.class);
        api = new ApiClient(this);
        if (vm.repository == null) vm.repository = new GameRepository(api);
        images = ImageLoader.get(this, api);
        bindViews();
        wireActions();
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

    private void bindViews() {
        ImageView logo = findViewById(R.id.logoImage);
        Bitmap logoBitmap = images.assetBitmap("genie/logo.png");
        if (logoBitmap != null) logo.setImageBitmap(logoBitmap);
        genieImage = findViewById(R.id.genieImage);
        genieUnder = findViewById(R.id.genieUnder);
        speechText = findViewById(R.id.speechText);
        questionBox = findViewById(R.id.questionBox);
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
        int[] buttonIds = {R.id.startButton, R.id.adminButton, R.id.aboutButton,
                R.id.undoButton, R.id.restartButton, R.id.correctButton, R.id.wrongButton,
                R.id.againButton, R.id.learnButton, R.id.again2Button};
        for (int id : buttonIds) allButtons.add(findViewById(id));
        // طفو هادئ للجنّي كما في الهوية الأصلية
        floatAnimator = ObjectAnimator.ofFloat(genieImage, "translationY", 0f, -12f);
        floatAnimator.setDuration(2250);
        floatAnimator.setRepeatMode(ValueAnimator.REVERSE);
        floatAnimator.setRepeatCount(ValueAnimator.INFINITE);
        floatAnimator.start();
        ObjectAnimator underFloat = ObjectAnimator.ofFloat(genieUnder, "translationY", 0f, -12f);
        underFloat.setDuration(2250);
        underFloat.setRepeatMode(ValueAnimator.REVERSE);
        underFloat.setRepeatCount(ValueAnimator.INFINITE);
        underFloat.start();
    }

    private void wireActions() {
        findViewById(R.id.startButton).setOnClickListener(v -> guard(this::startGame, true));
        findViewById(R.id.againButton).setOnClickListener(v -> guard(this::startGame, true));
        findViewById(R.id.again2Button).setOnClickListener(v -> guard(this::startGame, true));
        findViewById(R.id.restartButton).setOnClickListener(v -> guard(this::startGame, true));
        findViewById(R.id.adminButton).setOnClickListener(v ->
                startActivity(new Intent(this, AdminActivity.class)));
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
                            ads.roundFinished();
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

    private void startGame() {
        if (vm.roundFinishedPendingAd) {
            vm.roundFinishedPendingAd = false;
            ads.roundFinished();
        }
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
            questionProgress.setProgress(Math.min(100, Math.max(3, number * 100 / 30)));
            String text = step.optString("text");
            questionText.setText(text);
            int len = text.length();
            questionText.setTextSize(len <= 30 ? 21 : len <= 48 ? 19 : len <= 64 ? 18 : 16);
            if (!"sorry".equals(vm.mood) && !"angry".equals(vm.mood)) setMood("thinking");
            show("question");
        } else if ("announce".equals(type)) {
            JSONObject character = step.optJSONObject("character");
            announceText.setText(step.optString("message"));
            announceField.setText(character == null ? "" : character.optString("field"));
            String photo = character == null || character.isNull("photoUrl")
                    ? null : character.optString("photoUrl", null);
            images.load(announcePhoto, photo);
            announceActions.setVisibility(View.VISIBLE);
            againButton.setVisibility(View.GONE);
            vm.confirmed = false;
            setMood("happy");
            show("announce");
        } else if ("give_up".equals(type)) {
            vm.roundFinishedPendingAd = true;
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
        announcePanel.setVisibility("announce".equals(screen) ? View.VISIBLE : View.GONE);
        giveUpPanel.setVisibility("giveup".equals(screen) ? View.VISIBLE : View.GONE);
        boolean question = "question".equals(screen);
        questionBox.setVisibility(question ? View.VISIBLE : View.GONE);
        speechText.setVisibility(question ? View.GONE : View.VISIBLE);
    }

    /** تعبير ثابت طوال السؤال، يتبدل بتلاشٍ متداخل دون اختفاء لحظي. */
    private void setMood(String mood) {
        vm.mood = mood;
        speechText.setText(speechFor(mood));
        Bitmap next = images.assetBitmap("genie/char-" + faceFor(mood) + ".png");
        if (next == null) return;
        Bitmap current = null;
        if (genieImage.getDrawable() instanceof android.graphics.drawable.BitmapDrawable) {
            current = ((android.graphics.drawable.BitmapDrawable) genieImage.getDrawable()).getBitmap();
        }
        if (current == next) return;
        if (current != null) {
            genieUnder.setImageBitmap(current);
            genieUnder.setAlpha(1f);
        }
        genieImage.setImageBitmap(next);
        genieImage.setAlpha(0f);
        genieImage.animate().alpha(1f).setDuration(450).start();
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
