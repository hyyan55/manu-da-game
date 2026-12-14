package com.hayyan.manuda.ui;

import android.content.Intent;
import android.net.Uri;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.view.View;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

import com.google.android.material.materialswitch.MaterialSwitch;
import com.hayyan.manuda.BuildConfig;
import com.hayyan.manuda.R;
import com.hayyan.manuda.ads.AdsManager;
import com.hayyan.manuda.data.ApiClient;
import com.hayyan.manuda.data.ImageLoader;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/** الإعدادات وحول والترخيص وسياسة الخصوصية، Native بالكامل. */
public final class AboutActivity extends AppCompatActivity {
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_about);
        ApiClient api = new ApiClient(this);
        ImageLoader images = ImageLoader.get(this, api);
        Bitmap logo = images.assetBitmap("genie/logo.png");
        if (logo != null) ((ImageView) findViewById(R.id.aboutLogo)).setImageBitmap(logo);
        ((TextView) findViewById(R.id.versionText))
                .setText("الإصدار " + BuildConfig.VERSION_NAME);
        ((TextView) findViewById(R.id.privacyText)).setText(readAsset("privacy.txt"));
        ((TextView) findViewById(R.id.licenseText)).setText(readAsset("license.txt"));

        MaterialSwitch adsSwitch = findViewById(R.id.adsSwitch);
        adsSwitch.setChecked(AdsManager.adsEnabled(this));
        adsSwitch.setOnCheckedChangeListener((button, checked) ->
                AdsManager.setAdsEnabled(this, checked));

        View privacyOptions = findViewById(R.id.privacyOptionsButton);
        privacyOptions.setVisibility(View.VISIBLE);
        privacyOptions.setOnClickListener(v -> startActivity(new Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://www.appbrain.com/docs/privacy/sdk-privacy"))));
        findViewById(R.id.adminFromAboutButton).setOnClickListener(v ->
                startActivity(new Intent(this, AdminActivity.class)));
    }

    private String readAsset(String name) {
        StringBuilder sb = new StringBuilder();
        try (InputStream in = getAssets().open(name);
             BufferedReader reader = new BufferedReader(
                     new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) sb.append(line).append('\n');
        } catch (Exception e) {
            return "منو ده؟ © حيان محمد. جميع الحقوق محفوظة.";
        }
        return sb.toString().trim();
    }

}
