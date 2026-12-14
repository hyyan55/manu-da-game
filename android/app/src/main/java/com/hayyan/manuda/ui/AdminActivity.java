package com.hayyan.manuda.ui;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Spinner;
import android.widget.TextView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.lifecycle.ViewModelProvider;
import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.google.android.material.button.MaterialButton;
import com.google.android.material.chip.Chip;
import com.google.android.material.chip.ChipGroup;
import com.hayyan.manuda.R;
import com.hayyan.manuda.data.ApiClient;
import com.hayyan.manuda.data.ImageLoader;
import com.hayyan.manuda.model.CharacterItem;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * لوحة المشرف Native بالكامل بنفس API والمصادقة: دخول، بانتظار القبول،
 * كل الشخصيات بحثاً وفلترة وترتيباً وإحصاءات، بطاقة كاملة بصور مرشحة
 * ومختارة واحدة ثابتة، رابط مشاركة، واختيار من المعرض يُحفظ في القاعدة.
 * لا JSON ظاهر للمشرف أبداً.
 */
public final class AdminActivity extends AppCompatActivity {
    private AdminViewModel vm;
    private ApiClient api;
    private ImageLoader images;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private View loadingView;
    private View loginView;
    private View panelView;
    private ProgressBar progress;
    private TextView loadingText;
    private Button retryButton;
    private EditText usernameInput;
    private EditText passwordInput;
    private TextView loginError;
    private Button loginButton;
    private TextView alertText;
    private MaterialButton pendingTab;
    private MaterialButton allTab;
    private View pendingSection;
    private View allSection;
    private View detailSection;
    private LinearLayout pendingList;
    private TextView pendingEmpty;
    private EditText searchInput;
    private Spinner fieldFilter;
    private Spinner statusFilter;
    private Spinner sortSpinner;
    private TextView countText;
    private TextView allEmpty;
    private CharacterAdapter allAdapter;
    private LinearLayout detailContainer;

    private final List<String> fieldKeys = new ArrayList<>();
    private final String[] statusKeys = {"", "approved", "pending", "rejected"};
    private final String[] sortKeys = {"recent", "wrong", "correct", "searches", "name"};
    private boolean filtersReady;
    private ConnectivityManager.NetworkCallback networkCallback;

    /** اختيار صورة المعرض للبطاقة الحالية. */
    private CharacterItem galleryTarget;
    private PhotoAdapter galleryAdapter;
    private TextView galleryMessage;
    private ImageView galleryHeadPhoto;
    private ActivityResultLauncher<String> galleryLauncher;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_admin);
        vm = new ViewModelProvider(this).get(AdminViewModel.class);
        api = new ApiClient(this);
        images = ImageLoader.get(this, api);
        bindViews();
        galleryLauncher = registerForActivityResult(
                new ActivityResultContracts.GetContent(), uri -> {
                    if (uri != null && galleryTarget != null) uploadGalleryPhoto(uri);
                });
        wireActions();
        watchNetwork();
        if (vm.loaded) {
            showPanel();
            renderAll();
        } else {
            load();
        }
    }

    private void bindViews() {
        loadingView = findViewById(R.id.adminLoading);
        loginView = findViewById(R.id.adminLogin);
        panelView = findViewById(R.id.adminPanel);
        progress = findViewById(R.id.adminProgress);
        loadingText = findViewById(R.id.adminLoadingText);
        retryButton = findViewById(R.id.adminRetryButton);
        usernameInput = findViewById(R.id.usernameInput);
        passwordInput = findViewById(R.id.passwordInput);
        loginError = findViewById(R.id.loginError);
        loginButton = findViewById(R.id.loginButton);
        alertText = findViewById(R.id.adminAlert);
        pendingTab = findViewById(R.id.pendingTab);
        allTab = findViewById(R.id.allTab);
        pendingSection = findViewById(R.id.pendingSection);
        allSection = findViewById(R.id.allSection);
        detailSection = findViewById(R.id.detailSection);
        pendingList = findViewById(R.id.pendingList);
        pendingEmpty = findViewById(R.id.pendingEmpty);
        searchInput = findViewById(R.id.searchInput);
        fieldFilter = findViewById(R.id.fieldFilter);
        statusFilter = findViewById(R.id.statusFilter);
        sortSpinner = findViewById(R.id.sortSpinner);
        countText = findViewById(R.id.countText);
        allEmpty = findViewById(R.id.allEmpty);
        detailContainer = findViewById(R.id.detailContainer);
        Bitmap logo = images.assetBitmap("genie/logo.png");
        if (logo != null) {
            ((ImageView) findViewById(R.id.adminLogo)).setImageBitmap(logo);
            ((ImageView) findViewById(R.id.loginLogo)).setImageBitmap(logo);
        }
        RecyclerView allList = findViewById(R.id.allList);
        allList.setLayoutManager(new LinearLayoutManager(this));
        allAdapter = new CharacterAdapter(images, this::openDetail);
        allList.setAdapter(allAdapter);
        setupFilters();
    }

    private void setupFilters() {
        fieldKeys.add("");
        List<String> fieldLabels = new ArrayList<>();
        fieldLabels.add("كل المجالات");
        for (Map.Entry<String, String> e : CharacterItem.FIELDS.entrySet()) {
            fieldKeys.add(e.getKey());
            fieldLabels.add(e.getValue());
        }
        fieldFilter.setAdapter(spinnerAdapter(fieldLabels));
        statusFilter.setAdapter(spinnerAdapter(new ArrayList<>(java.util.Arrays.asList(
                "كل الحالات", "في اللعب", "بانتظار القبول", "مرفوضة"))));
        sortSpinner.setAdapter(spinnerAdapter(new ArrayList<>(java.util.Arrays.asList(
                "الأحدث بحثاً/إعلاناً", "الأكثر خطأ", "الأكثر صحة", "الأكثر بحثاً", "الاسم"))));
        AdapterView.OnItemSelectedListener listener = new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
                if (filtersReady) renderAllList();
            }
            @Override public void onNothingSelected(AdapterView<?> p) {}
        };
        fieldFilter.setOnItemSelectedListener(listener);
        statusFilter.setOnItemSelectedListener(listener);
        sortSpinner.setOnItemSelectedListener(listener);
        searchInput.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {
                if (filtersReady) renderAllList();
            }
            @Override public void afterTextChanged(Editable s) {}
        });
        filtersReady = true;
    }

    private ArrayAdapter<String> spinnerAdapter(List<String> labels) {
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
                android.R.layout.simple_spinner_item, labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        return adapter;
    }

    private void wireActions() {
        retryButton.setOnClickListener(v -> load());
        loginButton.setOnClickListener(v -> login());
        passwordInput.setOnEditorActionListener((v, actionId, event) -> {
            login();
            return true;
        });
        findViewById(R.id.logoutButton).setOnClickListener(v -> {
            api.post("/api/admin/logout", new JSONObject(), new ApiClient.ResultCallback() {
                @Override public void onSuccess(JSONObject data) {
                    runOnUiThread(() -> showLogin(""));
                }
                @Override public void onError(ApiClient.ApiError error) {
                    runOnUiThread(() -> showLogin(""));
                }
            });
            vm.loaded = false;
            vm.allCharacters.clear();
            vm.pendingCharacters.clear();
        });
        pendingTab.setOnClickListener(v -> showTab("pending"));
        allTab.setOnClickListener(v -> showTab("all"));
        findViewById(R.id.backButton).setOnClickListener(v -> showTab(vm.currentTab));
    }

    private void login() {
        loginButton.setEnabled(false);
        JSONObject body = new JSONObject();
        try {
            body.put("username", usernameInput.getText().toString().trim());
            body.put("password", passwordInput.getText().toString());
        } catch (JSONException ignored) {}
        api.post("/api/admin/login", body, new ApiClient.ResultCallback() {
            @Override public void onSuccess(JSONObject data) {
                runOnUiThread(() -> {
                    loginButton.setEnabled(true);
                    passwordInput.setText("");
                    load();
                });
            }
            @Override public void onError(ApiClient.ApiError error) {
                runOnUiThread(() -> {
                    loginButton.setEnabled(true);
                    showLogin(error.displayMessage("تعذّر تسجيل الدخول، حاول مجدداً"));
                });
            }
        });
    }

    private void load() {
        loadingView.setVisibility(View.VISIBLE);
        loginView.setVisibility(View.GONE);
        panelView.setVisibility(View.GONE);
        progress.setVisibility(View.VISIBLE);
        loadingText.setText("جارٍ التحميل…");
        retryButton.setVisibility(View.GONE);
        api.get("/api/admin/characters", new ApiClient.ResultCallback() {
            @Override public void onSuccess(JSONObject data) {
                runOnUiThread(() -> {
                    vm.allCharacters.clear();
                    vm.pendingCharacters.clear();
                    JSONArray all = data.optJSONArray("characters");
                    if (all != null) {
                        for (int i = 0; i < all.length(); i++) {
                            vm.allCharacters.add(CharacterItem.fromJson(all.optJSONObject(i)));
                        }
                    }
                    JSONArray pending = data.optJSONArray("pending");
                    if (pending != null) {
                        for (int i = 0; i < pending.length(); i++) {
                            vm.pendingCharacters.add(
                                    CharacterItem.fromJson(pending.optJSONObject(i)));
                        }
                    } else {
                        for (CharacterItem c : vm.allCharacters) {
                            if ("pending".equals(c.status)) vm.pendingCharacters.add(c);
                        }
                    }
                    vm.loaded = true;
                    showPanel();
                    renderAll();
                });
            }
            @Override public void onError(ApiClient.ApiError error) {
                runOnUiThread(() -> {
                    if (error.status == 401) showLogin("");
                    else if (error.status == 503) {
                        showLogin(error.displayMessage("لوحة المشرف غير مفعلة حالياً"));
                    } else {
                        showLoadError(error.displayMessage("تعذّر تحميل اللوحة، حاول مجدداً"));
                    }
                });
            }
        });
    }

    private void showLogin(String message) {
        loadingView.setVisibility(View.GONE);
        panelView.setVisibility(View.GONE);
        loginView.setVisibility(View.VISIBLE);
        if (message == null || message.isEmpty()) {
            loginError.setVisibility(View.GONE);
        } else {
            loginError.setText(message);
            loginError.setVisibility(View.VISIBLE);
        }
    }

    private void showLoadError(String message) {
        loginView.setVisibility(View.GONE);
        panelView.setVisibility(View.GONE);
        loadingView.setVisibility(View.VISIBLE);
        progress.setVisibility(View.GONE);
        loadingText.setText(message);
        retryButton.setVisibility(View.VISIBLE);
    }

    private void showPanel() {
        loadingView.setVisibility(View.GONE);
        loginView.setVisibility(View.GONE);
        panelView.setVisibility(View.VISIBLE);
        showTab(vm.currentTab);
    }

    private void showAlert(String message) {
        if (message == null || message.isEmpty()) {
            alertText.setVisibility(View.GONE);
        } else {
            alertText.setText(message);
            alertText.setVisibility(View.VISIBLE);
        }
    }

    private void showTab(String tab) {
        vm.currentTab = tab;
        detailSection.setVisibility(View.GONE);
        pendingSection.setVisibility("pending".equals(tab) ? View.VISIBLE : View.GONE);
        allSection.setVisibility("all".equals(tab) ? View.VISIBLE : View.GONE);
        pendingTab.setBackgroundTintList(android.content.res.ColorStateList.valueOf(
                getResources().getColor("pending".equals(tab) ? R.color.green : R.color.paper2)));
        allTab.setBackgroundTintList(android.content.res.ColorStateList.valueOf(
                getResources().getColor("all".equals(tab) ? R.color.green : R.color.paper2)));
    }

    private void renderAll() {
        pendingTab.setText("بانتظار القبول (" + vm.pendingCharacters.size() + ")");
        pendingList.removeAllViews();
        pendingEmpty.setVisibility(vm.pendingCharacters.isEmpty() ? View.VISIBLE : View.GONE);
        for (CharacterItem c : vm.pendingCharacters) {
            pendingList.addView(buildCard(c));
        }
        renderAllList();
        showTab(vm.currentTab);
    }

    private void renderAllList() {
        String query = searchInput.getText().toString().trim();
        String field = fieldKeys.get(Math.max(0, fieldFilter.getSelectedItemPosition()));
        String status = statusKeys[Math.max(0, statusFilter.getSelectedItemPosition())];
        String sort = sortKeys[Math.max(0, sortSpinner.getSelectedItemPosition())];
        List<CharacterItem> rows = new ArrayList<>();
        for (CharacterItem c : vm.allCharacters) {
            if (!query.isEmpty() && !c.name.contains(query)) continue;
            if (!field.isEmpty() && !field.equals(c.field)) continue;
            if (!status.isEmpty() && !status.equals(c.status)) continue;
            rows.add(c);
        }
        Comparator<CharacterItem> comparator;
        switch (sort) {
            case "wrong": comparator = (a, b) -> Integer.compare(b.wrong, a.wrong); break;
            case "correct": comparator = (a, b) -> Integer.compare(b.correct, a.correct); break;
            case "searches": comparator = (a, b) -> Integer.compare(b.searches, a.searches); break;
            case "name": comparator = (a, b) -> a.name.compareTo(b.name); break;
            default: comparator = (a, b) -> Long.compare(b.lastTimeMillis(), a.lastTimeMillis());
        }
        rows.sort(comparator);
        countText.setText(rows.size() + " شخصية من " + vm.allCharacters.size());
        allEmpty.setVisibility(rows.isEmpty() ? View.VISIBLE : View.GONE);
        allAdapter.submit(rows);
    }

    private void openDetail(CharacterItem item) {
        vm.detail = item;
        pendingSection.setVisibility(View.GONE);
        allSection.setVisibility(View.GONE);
        detailContainer.removeAllViews();
        detailContainer.addView(buildCard(item));
        detailSection.setVisibility(View.VISIBLE);
    }

    // ===== بطاقة الشخصية الكاملة =====

    private LinearLayout buildCard(CharacterItem c) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackgroundResource(R.drawable.bg_card_solid);
        card.setPadding(dp(12), dp(12), dp(12), dp(12));
        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        cardParams.topMargin = dp(10);
        card.setLayoutParams(cardParams);

        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(android.view.Gravity.CENTER_VERTICAL);
        ImageView headPhoto = new ImageView(this);
        headPhoto.setLayoutParams(new LinearLayout.LayoutParams(dp(54), dp(68)));
        headPhoto.setScaleType(ImageView.ScaleType.CENTER_CROP);
        images.load(headPhoto, c.selectedPhoto());
        LinearLayout titleBox = new LinearLayout(this);
        titleBox.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleParams.setMarginStart(dp(10));
        titleBox.setLayoutParams(titleParams);
        titleBox.addView(text(c.name, 19, true, R.color.ink));
        titleBox.addView(text(c.fieldLabel(), 15, true, R.color.green_dark));
        head.addView(headPhoto);
        head.addView(titleBox);
        card.addView(head);

        TextView factsLine = text(c.factsLine(), 15, true, R.color.ink);
        factsLine.setPadding(0, dp(8), 0, 0);
        card.addView(factsLine);

        TextView stats = text(c.statsText(), 14, true, R.color.ink);
        stats.setBackgroundResource(R.drawable.bg_card_solid);
        stats.setPadding(dp(10), dp(6), dp(10), dp(6));
        LinearLayout.LayoutParams statsParams = wrapParams();
        statsParams.topMargin = dp(8);
        stats.setLayoutParams(statsParams);
        card.addView(stats);

        if (!c.traitLabels.isEmpty()) {
            ChipGroup chips = new ChipGroup(this);
            chips.setChipSpacingHorizontal(dp(5));
            chips.setChipSpacingVertical(dp(5));
            LinearLayout.LayoutParams chipParams = wrapParams();
            chipParams.topMargin = dp(8);
            chips.setLayoutParams(chipParams);
            for (String label : c.traitLabels) {
                Chip chip = new Chip(this);
                chip.setText(label);
                chip.setClickable(false);
                chip.setCheckable(false);
                chips.addView(chip);
            }
            card.addView(chips);
        }

        for (Map.Entry<String, String> fact : c.facts.entrySet()) {
            TextView row = text(fact.getKey() + ": " + fact.getValue(), 15, false, R.color.ink);
            row.setPadding(0, dp(4), 0, 0);
            card.addView(row);
        }

        List<String> sigs = c.allSigs();
        if (!sigs.isEmpty()) {
            TextView title = text("أسئلة مميزة (" + sigs.size() + "):", 15, true, R.color.ink);
            title.setPadding(0, dp(8), 0, 0);
            card.addView(title);
            for (String q : sigs) {
                TextView row = text("• " + q, 15, true, R.color.ink);
                row.setPadding(dp(6), dp(2), 0, 0);
                card.addView(row);
            }
        }

        if (c.summary != null && !c.summary.isEmpty()) {
            TextView summary = text(c.summary, 15, false, R.color.ink_soft);
            summary.setPadding(0, dp(8), 0, 0);
            summary.setMaxLines(2);
            card.addView(summary);
            if (c.summary.length() > 110) {
                Button more = textButton("المزيد");
                more.setOnClickListener(v -> {
                    boolean open = summary.getMaxLines() != Integer.MAX_VALUE;
                    summary.setMaxLines(open ? Integer.MAX_VALUE : 2);
                    more.setText(open ? "أقل" : "المزيد");
                });
                card.addView(more);
            }
        }

        if (!c.sources.isEmpty()) {
            ChipGroup sources = new ChipGroup(this);
            sources.setChipSpacingHorizontal(dp(6));
            sources.setChipSpacingVertical(dp(6));
            LinearLayout.LayoutParams sourceParams = wrapParams();
            sourceParams.topMargin = dp(9);
            sources.setLayoutParams(sourceParams);
            for (String[] source : c.sources) {
                Chip chip = new Chip(this);
                chip.setText(source[0] + " ↗");
                chip.setOnClickListener(v -> {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(source[1])));
                    } catch (Exception ignored) {}
                });
                sources.addView(chip);
            }
            card.addView(sources);
        }

        card.addView(buildPhotoPicker(c, headPhoto));

        if ("pending".equals(c.status)) {
            LinearLayout actions = new LinearLayout(this);
            actions.setOrientation(LinearLayout.HORIZONTAL);
            LinearLayout.LayoutParams actionParams = wrapParams();
            actionParams.topMargin = dp(12);
            actions.setLayoutParams(actionParams);
            MaterialButton approve = new MaterialButton(this);
            approve.setText("اعتماد");
            approve.setTextSize(17);
            approve.setBackgroundTintList(android.content.res.ColorStateList.valueOf(
                    getResources().getColor(R.color.green)));
            LinearLayout.LayoutParams approveParams = new LinearLayout.LayoutParams(
                    0, dp(54), 1.25f);
            approveParams.setMarginEnd(dp(5));
            approve.setLayoutParams(approveParams);
            MaterialButton reject = new MaterialButton(this);
            reject.setText("رفض");
            reject.setTextSize(17);
            reject.setTextColor(getResources().getColor(R.color.red_dark));
            reject.setBackgroundTintList(android.content.res.ColorStateList.valueOf(
                    getResources().getColor(R.color.white)));
            LinearLayout.LayoutParams rejectParams = new LinearLayout.LayoutParams(
                    0, dp(54), 1f);
            rejectParams.setMarginStart(dp(5));
            reject.setLayoutParams(rejectParams);
            approve.setOnClickListener(v -> {
                approve.setEnabled(false);
                reject.setEnabled(false);
                JSONObject edit = new JSONObject();
                JSONObject body = new JSONObject();
                try {
                    if (c.selectedPhoto() != null) edit.put("photoUrl", c.selectedPhoto());
                    body.put("edit", edit);
                } catch (JSONException ignored) {}
                api.post("/api/admin/characters/" + Uri.encode(c.slug) + "/approve", body,
                        actionCallback(approve, reject, "تعذّر الاعتماد، حاول مجدداً"));
            });
            reject.setOnClickListener(v -> {
                approve.setEnabled(false);
                reject.setEnabled(false);
                api.post("/api/admin/characters/" + Uri.encode(c.slug) + "/reject",
                        new JSONObject(),
                        actionCallback(approve, reject, "تعذّر الرفض، حاول مجدداً"));
            });
            actions.addView(approve);
            actions.addView(reject);
            card.addView(actions);
        }
        return card;
    }

    private ApiClient.ResultCallback actionCallback(Button a, Button b, String fallback) {
        return new ApiClient.ResultCallback() {
            @Override public void onSuccess(JSONObject data) {
                runOnUiThread(() -> {
                    showAlert("");
                    load();
                });
            }
            @Override public void onError(ApiClient.ApiError error) {
                runOnUiThread(() -> {
                    a.setEnabled(true);
                    b.setEnabled(true);
                    if (error.status == 401) showLogin("انتهت الجلسة، سجّل الدخول مجدداً");
                    else showAlert(error.displayMessage(fallback));
                });
            }
        };
    }

    private LinearLayout buildPhotoPicker(CharacterItem c, ImageView headPhoto) {
        LinearLayout picker = new LinearLayout(this);
        picker.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams pickerParams = wrapParams();
        pickerParams.topMargin = dp(10);
        picker.setLayoutParams(pickerParams);

        List<String> candidates = c.realCandidates();
        TextView title = text(candidates.size() > 1
                ? "اختر الصورة المناسبة (" + candidates.size() + ")" : "الصورة",
                16, true, R.color.ink);
        picker.addView(title);

        TextView photoMessage = text("", 14, true, R.color.ink_soft);
        RecyclerView grid = new RecyclerView(this);
        grid.setLayoutManager(new GridLayoutManager(this, 3));
        grid.setNestedScrollingEnabled(false);
        LinearLayout.LayoutParams gridParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        gridParams.topMargin = dp(6);
        grid.setLayoutParams(gridParams);

        final PhotoAdapter[] adapterRef = new PhotoAdapter[1];
        final int[] chooseSeq = {0};
        PhotoAdapter adapter = new PhotoAdapter(images, url -> {
            int seq = ++chooseSeq[0];
            String previous = adapterRef[0].selected();
            adapterRef[0].setSelected(url);
            images.load(headPhoto, url);
            photoMessage.setText("جارٍ حفظ اختيارك…");
            JSONObject body = new JSONObject();
            try { body.put("photoUrl", url); } catch (JSONException ignored) {}
            api.post("/api/admin/characters/" + Uri.encode(c.slug) + "/photo", body,
                    new ApiClient.ResultCallback() {
                        @Override public void onSuccess(JSONObject data) {
                            runOnUiThread(() -> {
                                if (seq != chooseSeq[0]) return;
                                JSONObject character = data.optJSONObject("character");
                                String saved = character == null ? url
                                        : character.optString("photoUrl", url);
                                adapterRef[0].add(saved);
                                adapterRef[0].setSelected(saved);
                                c.photoUrl = saved;
                                c.photoSelected = true;
                                if (!c.photoCandidates.contains(saved)) {
                                    c.photoCandidates.add(saved);
                                }
                                images.load(headPhoto, saved);
                                photoMessage.setText("حُفظ اختيارك ✓ ولن يتغير إلا بإرادتك");
                            });
                        }
                        @Override public void onError(ApiClient.ApiError error) {
                            runOnUiThread(() -> {
                                if (seq != chooseSeq[0]) return;
                                adapterRef[0].setSelected(previous);
                                images.load(headPhoto, previous);
                                if (error.status == 401) {
                                    showLogin("انتهت الجلسة، سجّل الدخول مجدداً");
                                } else {
                                    photoMessage.setText(error.displayMessage(
                                            "تعذّر حفظ الاختيار، حاول مجدداً"));
                                }
                            });
                        }
                    });
        });
        adapterRef[0] = adapter;
        adapter.submit(candidates, c.selectedPhoto());
        grid.setAdapter(adapter);
        picker.addView(grid);
        if (candidates.isEmpty()) {
            picker.addView(text("لا صورة حقيقية بعد، تظهر الافتراضية.", 14, true, R.color.ink_soft));
        }

        MaterialButton galleryButton = new MaterialButton(this);
        galleryButton.setText("🖼 اختر من المعرض");
        galleryButton.setTextSize(17);
        galleryButton.setBackgroundTintList(android.content.res.ColorStateList.valueOf(
                getResources().getColor(R.color.green)));
        LinearLayout.LayoutParams galleryParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(52));
        galleryParams.topMargin = dp(10);
        galleryButton.setLayoutParams(galleryParams);
        galleryButton.setOnClickListener(v -> {
            galleryTarget = c;
            galleryAdapter = adapter;
            galleryMessage = photoMessage;
            galleryHeadPhoto = headPhoto;
            galleryLauncher.launch("image/*");
        });
        picker.addView(galleryButton);

        LinearLayout manual = new LinearLayout(this);
        manual.setOrientation(LinearLayout.HORIZONTAL);
        manual.setGravity(android.view.Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams manualParams = wrapParams();
        manualParams.topMargin = dp(8);
        manual.setLayoutParams(manualParams);
        EditText manualInput = new EditText(this);
        manualInput.setHint("أو الصق رابط صورة أو مشاركة…");
        manualInput.setSingleLine(true);
        manualInput.setTextDirection(View.TEXT_DIRECTION_LTR);
        manualInput.setLayoutParams(new LinearLayout.LayoutParams(
                0, dp(50), 1f));
        MaterialButton manualButton = new MaterialButton(this);
        manualButton.setText("تحقق وأضف");
        LinearLayout.LayoutParams manualButtonParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, dp(50));
        manualButtonParams.setMarginStart(dp(7));
        manualButton.setLayoutParams(manualButtonParams);
        manualButton.setOnClickListener(v -> {
            String url = manualInput.getText().toString().trim();
            if (url.isEmpty()) return;
            manualButton.setEnabled(false);
            photoMessage.setText("جارٍ التحقق…");
            JSONObject body = new JSONObject();
            try { body.put("url", url); } catch (JSONException ignored) {}
            api.post("/api/admin/verify-photo", body, new ApiClient.ResultCallback() {
                @Override public void onSuccess(JSONObject data) {
                    runOnUiThread(() -> {
                        manualButton.setEnabled(true);
                        if (!data.optBoolean("ok")) {
                            photoMessage.setText(data.optString("message", "الرابط غير صالح"));
                            return;
                        }
                        String verified = data.optString("url");
                        adapter.add(verified);
                        manualInput.setText("");
                        // اختيارها وحفظها فوراً بنفس مسار الضغط على مرشحة
                        JSONObject save = new JSONObject();
                        try { save.put("photoUrl", verified); } catch (JSONException ignored) {}
                        adapter.setSelected(verified);
                        images.load(headPhoto, verified);
                        api.post("/api/admin/characters/" + Uri.encode(c.slug) + "/photo", save,
                                new ApiClient.ResultCallback() {
                                    @Override public void onSuccess(JSONObject savedData) {
                                        runOnUiThread(() -> {
                                            c.photoUrl = verified;
                                            c.photoSelected = true;
                                            if (!c.photoCandidates.contains(verified)) {
                                                c.photoCandidates.add(verified);
                                            }
                                            photoMessage.setText(
                                                    "حُفظ اختيارك ✓ ولن يتغير إلا بإرادتك");
                                        });
                                    }
                                    @Override public void onError(ApiClient.ApiError error) {
                                        runOnUiThread(() -> photoMessage.setText(
                                                error.displayMessage(
                                                        "تعذّر حفظ الاختيار، حاول مجدداً")));
                                    }
                                });
                    });
                }
                @Override public void onError(ApiClient.ApiError error) {
                    runOnUiThread(() -> {
                        manualButton.setEnabled(true);
                        if (error.status == 401) {
                            showLogin("انتهت الجلسة، سجّل الدخول مجدداً");
                        } else {
                            photoMessage.setText(error.displayMessage(
                                    "تعذّر التحقق، حاول مجدداً"));
                        }
                    });
                }
            });
        });
        manual.addView(manualInput);
        manual.addView(manualButton);
        picker.addView(manual);
        photoMessage.setPadding(0, dp(6), 0, 0);
        picker.addView(photoMessage);
        return picker;
    }

    /** ضغط صورة المعرض (حد 900px) وإرسالها لحفظها في قاعدة البيانات. */
    private void uploadGalleryPhoto(Uri uri) {
        CharacterItem target = galleryTarget;
        PhotoAdapter adapter = galleryAdapter;
        TextView message = galleryMessage;
        ImageView headPhoto = galleryHeadPhoto;
        if (message != null) message.setText("جارٍ ضغط الصورة وحفظها في قاعدة البيانات…");
        executor.execute(() -> {
            String imageData;
            try {
                imageData = compressGalleryPhoto(uri);
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (message != null) {
                        message.setText("تعذّرت قراءة الصورة من المعرض، جرّب صورة JPG أو PNG");
                    }
                });
                return;
            }
            JSONObject body = new JSONObject();
            try { body.put("imageData", imageData); } catch (JSONException ignored) {}
            api.post("/api/admin/characters/" + Uri.encode(target.slug) + "/photo-upload", body,
                    new ApiClient.ResultCallback() {
                        @Override public void onSuccess(JSONObject data) {
                            runOnUiThread(() -> {
                                String url = data.optString("url");
                                if (adapter != null) {
                                    adapter.add(url);
                                    adapter.setSelected(url);
                                }
                                target.photoUrl = url;
                                target.photoSelected = true;
                                if (!target.photoCandidates.contains(url)) {
                                    target.photoCandidates.add(url);
                                }
                                if (headPhoto != null) images.load(headPhoto, url);
                                if (message != null) {
                                    message.setText("حُفظت صورة المعرض في قاعدة البيانات ✓ "
                                            + "ولن تتغير إلا بإرادتك");
                                }
                            });
                        }
                        @Override public void onError(ApiClient.ApiError error) {
                            runOnUiThread(() -> {
                                if (error.status == 401) {
                                    showLogin("انتهت الجلسة، سجّل الدخول مجدداً");
                                } else if (message != null) {
                                    message.setText(error.displayMessage(
                                            "تعذّر حفظ الصورة، حاول مجدداً"));
                                }
                            });
                        }
                    });
        });
    }

    private String compressGalleryPhoto(Uri uri) throws Exception {
        Bitmap source;
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) throw new IllegalStateException("no stream");
            source = BitmapFactory.decodeStream(in);
        }
        if (source == null) throw new IllegalStateException("decode");
        float scale = Math.min(1f, 900f / Math.max(source.getWidth(), source.getHeight()));
        for (int attempt = 0; attempt < 6; attempt++) {
            int width = Math.max(1, Math.round(source.getWidth() * scale));
            int height = Math.max(1, Math.round(source.getHeight() * scale));
            Bitmap scaled = Bitmap.createScaledBitmap(source, width, height, true);
            Bitmap flattened = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(flattened);
            canvas.drawColor(Color.WHITE);
            canvas.drawBitmap(scaled, 0, 0, null);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            int quality = Math.max(55, 85 - attempt * 8);
            flattened.compress(Bitmap.CompressFormat.JPEG, quality, out);
            String dataUrl = "data:image/jpeg;base64,"
                    + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
            if (dataUrl.length() <= 700_000 || attempt == 5) return dataUrl;
            scale *= 0.8f;
        }
        throw new IllegalStateException("compress");
    }

    private TextView text(String value, float sizeSp, boolean bold, int colorRes) {
        TextView view = new TextView(this);
        view.setText(value == null ? "" : value);
        view.setTextSize(sizeSp);
        view.setTextColor(getResources().getColor(colorRes));
        if (bold) view.setTypeface(view.getTypeface(), android.graphics.Typeface.BOLD);
        view.setLayoutParams(wrapParams());
        return view;
    }

    private Button textButton(String label) {
        MaterialButton button = new MaterialButton(this, null,
                com.google.android.material.R.attr.materialButtonOutlinedStyle);
        button.setText(label);
        button.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, dp(42)));
        return button;
    }

    private LinearLayout.LayoutParams wrapParams() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void watchNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override public void onLost(Network network) {
                runOnUiThread(() -> {
                    if (api.isOnline()) return;
                    if (panelView.getVisibility() == View.VISIBLE) {
                        showAlert(ApiClient.OFFLINE_MESSAGE);
                    } else if (loginView.getVisibility() == View.VISIBLE) {
                        showLogin(ApiClient.OFFLINE_MESSAGE);
                    } else {
                        showLoadError(ApiClient.OFFLINE_MESSAGE);
                    }
                });
            }

            @Override public void onAvailable(Network network) {
                runOnUiThread(() -> {
                    showAlert("");
                    if (loadingView.getVisibility() == View.VISIBLE
                            && retryButton.getVisibility() == View.VISIBLE) {
                        load();
                    } else if (loginView.getVisibility() == View.VISIBLE
                            && ApiClient.OFFLINE_MESSAGE.equals(
                                    loginError.getText().toString())) {
                        showLogin("");
                    }
                });
            }
        };
        try {
            NetworkRequest request = new NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build();
            cm.registerNetworkCallback(request, networkCallback);
        } catch (Exception ignored) {}
    }

    @Override protected void onDestroy() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        if (cm != null && networkCallback != null) {
            try { cm.unregisterNetworkCallback(networkCallback); } catch (Exception ignored) {}
        }
        executor.shutdownNow();
        super.onDestroy();
    }
}
