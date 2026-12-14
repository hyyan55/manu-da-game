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
import com.hayyan.manuda.model.CharacterItem;

import java.util.ArrayList;
import java.util.List;

/** قائمة كل الشخصيات في الأدمن: صورة واسم ومجال وإحصاءات وحالة. */
public final class CharacterAdapter extends RecyclerView.Adapter<CharacterAdapter.Holder> {
    public interface OnClick { void onCharacter(CharacterItem item); }

    private final ImageLoader images;
    private final OnClick listener;
    private final List<CharacterItem> items = new ArrayList<>();

    public CharacterAdapter(ImageLoader images, OnClick listener) {
        this.images = images;
        this.listener = listener;
    }

    public void submit(List<CharacterItem> next) {
        items.clear();
        items.addAll(next);
        notifyDataSetChanged();
    }

    @NonNull @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext())
                .inflate(R.layout.item_character, parent, false);
        return new Holder(view);
    }

    @Override public void onBindViewHolder(@NonNull Holder holder, int position) {
        CharacterItem item = items.get(position);
        holder.name.setText(item.name);
        holder.sub.setText(item.fieldLabel() + " • " + item.statsText());
        holder.badge.setText(item.statusLabel());
        int color = "pending".equals(item.status) ? R.color.amber_ink
                : "rejected".equals(item.status) ? R.color.red_dark : R.color.green_dark;
        holder.badge.setTextColor(holder.itemView.getResources().getColor(color));
        images.load(holder.photo, item.selectedPhoto());
        holder.itemView.setOnClickListener(v -> listener.onCharacter(item));
    }

    @Override public int getItemCount() { return items.size(); }

    static final class Holder extends RecyclerView.ViewHolder {
        final ImageView photo;
        final TextView name;
        final TextView sub;
        final TextView badge;

        Holder(View view) {
            super(view);
            photo = view.findViewById(R.id.rowPhoto);
            name = view.findViewById(R.id.rowName);
            sub = view.findViewById(R.id.rowSub);
            badge = view.findViewById(R.id.rowBadge);
        }
    }
}
