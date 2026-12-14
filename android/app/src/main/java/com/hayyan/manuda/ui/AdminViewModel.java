package com.hayyan.manuda.ui;

import androidx.lifecycle.ViewModel;

import com.hayyan.manuda.model.CharacterItem;

import java.util.ArrayList;
import java.util.List;

/** بيانات لوحة المشرف وحالتها عبر إعادة إنشاء النشاط. */
public final class AdminViewModel extends ViewModel {
    public final List<CharacterItem> allCharacters = new ArrayList<>();
    public final List<CharacterItem> pendingCharacters = new ArrayList<>();
    public String currentTab = "pending";
    public boolean loaded;
    public CharacterItem detail;
}
