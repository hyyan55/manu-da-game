package com.hayyan.manuda.ui;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import com.hayyan.manuda.ManuDaApplication;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;

/**
 * شاشة خطأ عربية بسيطة بلا AppCompat وبلا موارد معقدة، حتى تعمل حتى
 * لو كان سبب الانهيار في تضخيم الواجهات نفسها.
 */
public final class CrashActivity extends Activity {
    public static final String EXTRA_REPORT = "report";

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ManuDaApplication.crashScreenShowing = true;
        String report = getIntent() != null
                ? getIntent().getStringExtra(EXTRA_REPORT) : null;
        if (report == null || report.isEmpty()) report = readSaved();

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(48, 64, 48, 48);
        root.setBackgroundColor(Color.rgb(220, 235, 250));

        TextView title = new TextView(this);
        title.setText("حصل خطأ، والتطبيق وقف");
        title.setTextSize(24);
        title.setTextColor(Color.rgb(16, 29, 53));
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        TextView hint = new TextView(this);
        hint.setText("صوّر الشاشة دي وأرسلها للمطوّر، فيها سبب الخطأ بالضبط.");
        hint.setTextSize(16);
        hint.setTextColor(Color.rgb(16, 29, 53));
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(0, 24, 0, 24);
        root.addView(hint);

        TextView details = new TextView(this);
        details.setText(report);
        details.setTextSize(12);
        details.setTextColor(Color.rgb(40, 40, 40));
        details.setTextIsSelectable(true);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(details);
        root.addView(scroll, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        final String toCopy = report;
        Button copy = new Button(this);
        copy.setText("نسخ سبب الخطأ");
        copy.setOnClickListener(v -> {
            ClipboardManager clipboard =
                    (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard != null) {
                clipboard.setPrimaryClip(ClipData.newPlainText("crash", toCopy));
                Toast.makeText(this, "اتنسخ", Toast.LENGTH_SHORT).show();
            }
        });
        root.addView(copy);

        Button restart = new Button(this);
        restart.setText("إعادة تشغيل اللعبة");
        restart.setOnClickListener(v -> {
            ManuDaApplication.crashScreenShowing = false;
            Intent intent = new Intent(this, MainActivity.class);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            startActivity(intent);
            finish();
        });
        root.addView(restart);

        setContentView(root);
    }

    private String readSaved() {
        try {
            File file = new File(getFilesDir(), ManuDaApplication.CRASH_FILE);
            StringBuilder out = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
                String line;
                while ((line = reader.readLine()) != null) out.append(line).append('\n');
            }
            return out.toString();
        } catch (Exception e) {
            return "ما قدرنا نقرأ سبب الخطأ المحفوظ.";
        }
    }
}
