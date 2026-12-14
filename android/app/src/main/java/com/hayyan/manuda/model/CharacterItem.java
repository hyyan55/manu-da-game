package com.hayyan.manuda.model;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/** شخصية كما يرسلها API الأدمن الحالي، بلا تغيير في الصيغة. */
public final class CharacterItem {
    public String slug = "";
    public String name = "";
    public String field = "";
    public String status = "";
    public boolean male;
    public boolean alive;
    public String era = "";
    public String region = "";
    public String photoUrl;
    public boolean photoSelected;
    public String summary = "";
    public String sig = "";
    public Double confidence;
    public final List<String> photoCandidates = new ArrayList<>();
    public final List<String> traitLabels = new ArrayList<>();
    public final List<String> sigs = new ArrayList<>();
    public final List<String[]> sources = new ArrayList<>(); // {label, url}
    public final Map<String, String> facts = new LinkedHashMap<>();
    public int correct;
    public int wrong;
    public int searches;
    public String lastSearchedAt;
    public String lastAnnouncedAt;

    public static final Map<String, String> FIELDS = new LinkedHashMap<>();
    public static final Map<String, String> ERAS = new LinkedHashMap<>();
    public static final Map<String, String> REGIONS = new LinkedHashMap<>();
    public static final Map<String, String> FACT_LABELS = new LinkedHashMap<>();
    public static final Map<String, String> STATUS_LABELS = new LinkedHashMap<>();

    static {
        FIELDS.put("singer", "الغناء");
        FIELDS.put("football", "كرة القدم");
        FIELDS.put("writer", "الأدب والشعر");
        FIELDS.put("politics", "السياسة والحكم");
        FIELDS.put("acting", "التمثيل والكوميديا");
        FIELDS.put("media", "الإعلام والصحافة");
        FIELDS.put("religion", "الدين والتصوف");
        FIELDS.put("society", "المجتمع والعلم والأعمال");
        FIELDS.put("sport", "رياضات أخرى غير كرة القدم");
        ERAS.put("old", "قبل 1970");
        ERAS.put("mid", "1970 – 1999");
        ERAS.put("new", "بعد 2000");
        REGIONS.put("north", "الشمال");
        REGIONS.put("central", "الوسط والعاصمة");
        REGIONS.put("east", "الشرق");
        REGIONS.put("west", "الغرب (دارفور/كردفان)");
        REGIONS.put("south", "الجنوب والنيل الأزرق");
        REGIONS.put("unknown", "غير معروفة");
        STATUS_LABELS.put("approved", "في اللعب");
        STATUS_LABELS.put("pending", "بانتظار القبول");
        STATUS_LABELS.put("rejected", "مرفوضة");
        String[][] factLabels = {
                {"nickname", "اللقب"}, {"birthPlace", "مكان الميلاد"}, {"city", "المدينة"},
                {"birthYear", "سنة الميلاد"}, {"deathYear", "سنة الوفاة"},
                {"famousWorks", "أعمال مشهورة"}, {"notableWorks", "أعمال مشهورة"},
                {"affiliation", "الانتماء"}, {"teams", "أندية/فرق"}, {"party", "الحزب"},
                {"positions", "مناصب"}, {"role", "الدور/المركز"}, {"instrument", "الآلة"},
                {"genre", "النوع الفني"}, {"occupation", "المهنة"}, {"educatedAt", "التعليم"},
                {"awards", "جوائز"}, {"distinctive", "سمات مميزة"}, {"employer", "جهة العمل"},
                {"memberOf", "عضوية"}, {"fieldOfWork", "مجال العمل"}, {"residence", "الإقامة"},
        };
        for (String[] pair : factLabels) FACT_LABELS.put(pair[0], pair[1]);
    }

    public static CharacterItem fromJson(JSONObject c) {
        CharacterItem item = new CharacterItem();
        if (c == null) return item;
        item.slug = c.optString("slug");
        item.name = c.optString("name");
        item.field = c.optString("field");
        item.status = c.optString("status");
        item.male = c.optBoolean("male");
        item.alive = c.optBoolean("alive");
        item.era = c.optString("era");
        item.region = c.optString("region");
        item.photoUrl = c.isNull("photoUrl") ? null : c.optString("photoUrl", null);
        if (item.photoUrl != null && item.photoUrl.isEmpty()) item.photoUrl = null;
        item.photoSelected = c.optBoolean("photoSelected");
        item.summary = c.optString("summary");
        item.sig = c.optString("sig");
        if (!c.isNull("confidence")) item.confidence = c.optDouble("confidence");
        addStrings(item.photoCandidates, c.optJSONArray("photoCandidates"));
        addStrings(item.traitLabels, c.optJSONArray("traitLabels"));
        addStrings(item.sigs, c.optJSONArray("sigs"));
        JSONArray sources = c.optJSONArray("sources");
        if (sources != null) {
            for (int i = 0; i < sources.length(); i++) {
                Object src = sources.opt(i);
                if (src instanceof JSONObject) {
                    JSONObject o = (JSONObject) src;
                    String url = o.optString("url");
                    if (!url.isEmpty()) item.sources.add(new String[]{
                            o.optString("label", "مصدر"), url});
                } else if (src instanceof String && !((String) src).isEmpty()) {
                    item.sources.add(new String[]{(String) src, (String) src});
                }
            }
        }
        JSONObject facts = c.optJSONObject("facts");
        if (facts != null) {
            for (Map.Entry<String, String> e : FACT_LABELS.entrySet()) {
                if (!facts.has(e.getKey()) || facts.isNull(e.getKey())) continue;
                Object v = facts.opt(e.getKey());
                String text;
                if (v instanceof JSONArray) {
                    List<String> parts = new ArrayList<>();
                    JSONArray arr = (JSONArray) v;
                    for (int i = 0; i < arr.length(); i++) parts.add(arr.optString(i));
                    text = join(parts, "، ");
                } else {
                    text = String.valueOf(v);
                }
                if (!text.isEmpty()) item.facts.put(e.getValue(), text);
            }
        }
        JSONObject stats = c.optJSONObject("stats");
        if (stats != null) {
            item.correct = stats.optInt("correct");
            item.wrong = stats.optInt("wrong");
            item.searches = stats.optInt("searches");
            item.lastSearchedAt = stats.isNull("lastSearchedAt")
                    ? null : stats.optString("lastSearchedAt", null);
            item.lastAnnouncedAt = stats.isNull("lastAnnouncedAt")
                    ? null : stats.optString("lastAnnouncedAt", null);
        }
        return item;
    }

    private static void addStrings(List<String> out, JSONArray arr) {
        if (arr == null) return;
        for (int i = 0; i < arr.length(); i++) {
            String v = arr.optString(i);
            if (!v.isEmpty() && !out.contains(v)) out.add(v);
        }
    }

    public String fieldLabel() {
        String label = FIELDS.get(field);
        return label == null ? field : label;
    }

    public String statusLabel() {
        String label = STATUS_LABELS.get(status);
        return label == null ? status : label;
    }

    public String factsLine() {
        List<String> parts = new ArrayList<>();
        parts.add(alive ? "على قيد الحياة" : (male ? "متوفى" : "متوفاة"));
        parts.add(male ? "رجل" : "امرأة");
        parts.add(ERAS.containsKey(era) ? ERAS.get(era) : era);
        parts.add(REGIONS.containsKey(region) ? REGIONS.get(region) : region);
        if (confidence != null) parts.add("ثقة البحث " + Math.round(confidence * 100) + "٪");
        return join(parts, " • ");
    }

    public String statsText() {
        return "صح " + correct + " • غلط " + wrong
                + " • بُحث عنها " + searches + " مرة"
                + " • آخر بحث: " + formatDate(lastSearchedAt)
                + " • آخر إعلان: " + formatDate(lastAnnouncedAt);
    }

    public long lastTimeMillis() {
        return Math.max(parseTime(lastSearchedAt), parseTime(lastAnnouncedAt));
    }

    public List<String> allSigs() {
        List<String> out = new ArrayList<>(sigs);
        if (sig != null && !sig.isEmpty() && !out.contains(sig)) out.add(sig);
        return out;
    }

    /** مرشحات حقيقية فقط: الافتراضية ليست مرشحة ولا تُعلَّم مختارة. */
    public List<String> realCandidates() {
        List<String> out = new ArrayList<>();
        for (String url : photoCandidates) {
            if (url != null && !isDefaultPhoto(url) && !out.contains(url)) out.add(url);
        }
        if (photoUrl != null && !isDefaultPhoto(photoUrl) && !out.contains(photoUrl)) {
            out.add(photoUrl);
        }
        return out;
    }

    public String selectedPhoto() {
        if (photoUrl != null && !isDefaultPhoto(photoUrl)) return photoUrl;
        List<String> candidates = realCandidates();
        return candidates.isEmpty() ? null : candidates.get(0);
    }

    public static boolean isDefaultPhoto(String url) {
        if (url == null) return false;
        String clean = url.trim().split("[?#]")[0].toLowerCase(Locale.ROOT);
        return clean.endsWith("default-avatar.svg");
    }

    private static String join(List<String> parts, String separator) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.size(); i++) {
            if (i > 0) sb.append(separator);
            sb.append(parts.get(i));
        }
        return sb.toString();
    }

    static long parseTime(String value) {
        if (value == null || value.isEmpty()) return 0;
        String[] patterns = {"yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", "yyyy-MM-dd'T'HH:mm:ss'Z'",
                "yyyy-MM-dd'T'HH:mm:ss"};
        for (String pattern : patterns) {
            try {
                SimpleDateFormat f = new SimpleDateFormat(pattern, Locale.US);
                f.setTimeZone(TimeZone.getTimeZone("UTC"));
                Date d = f.parse(value);
                if (d != null) return d.getTime();
            } catch (Exception ignored) {}
        }
        return 0;
    }

    public static String formatDate(String value) {
        long millis = parseTime(value);
        if (millis <= 0) return "لا مرة بعد";
        SimpleDateFormat f = new SimpleDateFormat("d MMM yyyy، h:mm a", new Locale("ar"));
        f.setTimeZone(TimeZone.getTimeZone("Africa/Khartoum"));
        return f.format(new Date(millis));
    }
}
