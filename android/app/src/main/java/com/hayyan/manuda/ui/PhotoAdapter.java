package com.hayyan.manuda.ui;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.hayyan.manuda.R;
import com.hayyan.manuda.data.ImageLoader;

import java.util.ArrayList;
import java.util.List;

/** شبكة الصور المرشحة: مختارة واحدة فقط تحمل العلامة دائماً. */
public final class PhotoAdapter extends RecyclerView.Adapter<PhotoAdapter.Holder> {
    public interface OnPick { void onPick(String url); }

    private final ImageLoader images;
    private final OnPick listener;
    private final List<String> urls = new ArrayList<>();
    private String selected;

    public PhotoAdapter(ImageLoader images, OnPick listener) {
        this.images = images;
        this.listener = listener;
    }

    public void submit(List<String> next, String selectedUrl) {
        urls.clear();
        urls.addAll(next);
        selected = selectedUrl;
        notifyDataSetChanged();
    }

    public void add(String url) {
        if (url == null || urls.contains(url)) return;
        urls.add(url);
        notifyItemInserted(urls.size() - 1);
    }

    public void setSelected(String url) {
        selected = url;
        notifyDataSetChanged();
    }

    public String selected() { return selected; }
    public int count() { return urls.size(); }

    @NonNull @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext())
                .inflate(R.layout.item_photo, parent, false);
        return new Holder(view);
    }

    @Override public void onBindViewHolder(@NonNull Holder holder, int position) {
        String url = urls.get(position);
        boolean isSelected = url != null && url.equals(selected);
        holder.badge.setVisibility(isSelected ? View.VISIBLE : View.GONE);
        holder.itemView.setSelected(isSelected);
        holder.itemView.setBackgroundResource(isSelected
                ? R.drawable.bg_photo_selected : R.drawable.bg_card_solid);
        images.load(holder.thumb, url);
        holder.itemView.setOnClickListener(v -> listener.onPick(url));
    }

    @Override public int getItemCount() { return urls.size(); }

    static final class Holder extends RecyclerView.ViewHolder {
        final ImageView thumb;
        final TextView badge;

        Holder(View view) {
            super(view);
            thumb = view.findViewById(R.id.photoThumb);
            badge = view.findViewById(R.id.photoSelected);
        }
    }
}
