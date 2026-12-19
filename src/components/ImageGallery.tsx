import { Image } from "expo-image";
import { useRef, useState } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { resolveMediaUrl } from "../api/client";
import type { ProductImage } from "../api/types";
import { colors, font, radius, spacing } from "../theme";

const MAX_W = 520;
/** Short, wide viewports (landscape / desktop) get a smaller gallery so it does not fill the screen. */
const SHORT_MAX_W = 360;

/** Square, swipeable photo pager. Reserves its box up front (no layout shift) and shows a placeholder with no photos. */
export function ImageGallery({ images, name }: { images: ProductImage[]; name: string }) {
  const { width: winW, height: winH } = useWindowDimensions();
  const maxW = winH < 900 && winW > 700 ? SHORT_MAX_W : MAX_W;
  const [width, setWidth] = useState(Math.min(winW - spacing.lg * 2, maxW));
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList<ProductImage>>(null);
  const count = images.length;

  if (count === 0) {
    return (
      <View style={[styles.box, { maxWidth: maxW }, styles.empty]}>
        <Text style={styles.emptyText}>No photo</Text>
      </View>
    );
  }

  // onScroll (not only onMomentumScrollEnd): react-native-web emits no momentum events.
  const sync = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i >= 0 && i < count && i !== index) setIndex(i);
  };

  return (
    <View
      style={[styles.box, { maxWidth: maxW }]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && w !== width) setWidth(w);
      }}
    >
      <FlatList
        ref={list}
        testID="gallery-list"
        data={images}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(im) => String(im.id)}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        extraData={width}
        scrollEventThrottle={16}
        onScroll={sync}
        onMomentumScrollEnd={sync}
        renderItem={({ item, index: i }) => (
          <View style={{ width, aspectRatio: 1, backgroundColor: colors.surface }}>
            <Image
              source={{ uri: resolveMediaUrl(item.url) ?? undefined }}
              contentFit="contain"
              priority={i === 0 ? "high" : "low"}
              transition={150}
              style={StyleSheet.absoluteFill}
              accessibilityLabel={`${name} photo ${i + 1} of ${count}`}
            />
          </View>
        )}
      />
      {count > 1 ? (
        <>
          <View style={styles.counter} pointerEvents="none">
            <Text style={styles.counterText}>{`${index + 1} / ${count}`}</Text>
          </View>
          <View style={styles.dots} pointerEvents="none">
            {images.map((im, i) => (
              <View key={im.id} style={[styles.dot, i === index && styles.dotOn]} />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: "100%",
    maxWidth: MAX_W,
    alignSelf: "center",
    aspectRatio: 1,
    overflow: "hidden",
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  empty: { alignItems: "center", justifyContent: "center" },
  emptyText: { color: colors.muted, fontSize: font.md },
  counter: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: "rgba(15,23,42,0.7)",
  },
  counterText: { color: colors.white, fontSize: font.sm, fontWeight: "600" },
  dots: { position: "absolute", bottom: spacing.sm, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { width: 20, backgroundColor: colors.green700 },
});
