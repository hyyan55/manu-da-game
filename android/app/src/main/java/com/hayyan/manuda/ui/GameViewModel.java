package com.hayyan.manuda.ui;

import androidx.lifecycle.ViewModel;

import com.hayyan.manuda.data.GameRepository;

import org.json.JSONObject;

/** حالة شاشة اللعب عبر إعادة إنشاء النشاط (تدوير/ذاكرة). */
public final class GameViewModel extends ViewModel {
    public GameRepository repository;
    public String screen = "start";
    public String mood = "welcome";
    public JSONObject currentStep;
    public boolean busy;
    public boolean roundFinishedPendingAd;
    public boolean confirmed;
}
