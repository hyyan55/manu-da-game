package com.hayyan.manuda;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.hayyan.manuda.model.CharacterItem;

import org.json.JSONObject;
import org.junit.Test;

public class NativeModelTest {
    @Test public void parsesAdminCharacterWithStatsAndFacts() throws Exception {
        JSONObject json = new JSONObject("{"
                + "\"slug\":\"soulja\",\"name\":\"أسامة أشرف\",\"field\":\"singer\","
                + "\"status\":\"pending\",\"male\":true,\"alive\":true,\"era\":\"new\","
                + "\"region\":\"central\",\"photoUrl\":\"https://example.com/a.jpg\","
                + "\"photoSelected\":true,"
                + "\"photoCandidates\":[\"https://example.com/a.jpg\",\"https://example.com/b.jpg\"],"
                + "\"traitLabels\":[\"غنّى بالعامية\"],"
                + "\"sigs\":[\"هل هو رابر سوداني؟\"],"
                + "\"facts\":{\"nickname\":\"سولجا\",\"birthYear\":1995},"
                + "\"sources\":[{\"label\":\"بيلبورد عربية\",\"url\":\"https://example.com\"}],"
                + "\"stats\":{\"correct\":3,\"wrong\":1,\"searches\":5,"
                + "\"lastSearchedAt\":\"2026-12-14T15:00:00.000Z\","
                + "\"lastAnnouncedAt\":\"2026-12-14T16:00:00.000Z\"}}");
        CharacterItem item = CharacterItem.fromJson(json);
        assertEquals("أسامة أشرف", item.name);
        assertEquals("الغناء", item.fieldLabel());
        assertEquals("بانتظار القبول", item.statusLabel());
        assertEquals(2, item.realCandidates().size());
        assertEquals("https://example.com/a.jpg", item.selectedPhoto());
        assertTrue(item.statsText().contains("صح 3"));
        assertTrue(item.statsText().contains("غلط 1"));
        assertTrue(item.statsText().contains("بُحث عنها 5 مرة"));
        assertEquals("سولجا", item.facts.get("اللقب"));
        assertEquals(1, item.sources.size());
        assertFalse(item.factsLine().contains("متوفاة"));
    }

    @Test public void defaultPhotoIsNeverCandidateOrSelected() throws Exception {
        JSONObject json = new JSONObject("{"
                + "\"name\":\"شخصية\",\"male\":false,\"alive\":false,"
                + "\"photoUrl\":\"default-avatar.svg\",\"photoCandidates\":[]}");
        CharacterItem item = CharacterItem.fromJson(json);
        assertTrue(item.realCandidates().isEmpty());
        assertNull(item.selectedPhoto());
        assertTrue(item.factsLine().contains("متوفاة"));
    }

    @Test public void duplicateCandidatesCollapseToOneSelected() throws Exception {
        JSONObject json = new JSONObject("{"
                + "\"name\":\"شخصية\",\"photoUrl\":\"https://example.com/a.jpg\","
                + "\"photoCandidates\":[\"https://example.com/a.jpg\","
                + "\"https://example.com/a.jpg\",\"default-avatar.svg\"]}");
        CharacterItem item = CharacterItem.fromJson(json);
        assertEquals(1, item.realCandidates().size());
        assertEquals("https://example.com/a.jpg", item.selectedPhoto());
    }
}
