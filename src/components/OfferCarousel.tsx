import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { resolveMediaUrl } from "../api/client";
import type { OfferPublic } from "../api/types";
import { classifyLink } from "../lib/links";
import { colors, font, radius, spacing } from "../theme";
import { useReduceMotion } from "./Loader";

export const OFFER_INTERVAL_MS = 4000;
const ASPECT = 16 / 7;
const isBackground = (s: string | null | undefined) => s === "background" || s === "inactive";

/** `offers === null` shows the skeleton in the same box; an empty list renders nothing. */
export function OfferCarousel({ offers }: { offers: OfferPublic[] | null }) {
  const router = useRouter();
  const reduce = useReduceMotion();
  const { width: winW } = useWindowDimensions();
  const [width, setWidth] = useState(winW - spacing.lg * 2);
  const [index, setIndex] = useState(0);
  const [touching, setTouching] = useState(false);
  const [active, setActive] = useState(!isBackground(AppState.currentState));
  const list = useRef<FlatList<OfferPublic>>(null);
  const dragged = useRef(false);
  const count = offers?.length ?? 0;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(!isBackground(s)));
    return () => sub?.remove();
  }, []);

  const goTo = useCallback(
    (i: number) => {
      if (count === 0) return;
      const next = ((i % count) + count) % count;
      setIndex(next);
      try {
        list.current?.scrollToIndex({ index: next, animated: !reduce });
      } catch {
        /* list not laid out yet */
      }
    },
    [count, reduce],
  );

  const paused = touching || !active;
  useEffect(() => {
    if (count < 2 || paused || reduce) return;
    const t = setTimeout(() => goTo(index + 1), OFFER_INTERVAL_MS);
    return () => clearTimeout(t);
  }, [count, paused, reduce, index, goTo]);

  if (offers === null) {
    return <View testID="offer-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, styles.skeleton]} />;
  }
  if (count === 0) return null;

  const open = (link: string | null) => {
    if (dragged.current) return; // the tap that ends a swipe must not open the link
    const kind = classifyLink(link);
    if (!link || !kind) return;
    const target = link.trim();
    if (kind === "internal") router.push(target as Href);
    else Linking.openURL(target).catch(() => undefined);
  };

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i >= 0 && i < count) setIndex(i);
    setTouching(false);
  };

  return (
    <View accessibilityRole="none" accessibilityLabel="Offers" style={styles.wrap}>
      <View
        testID="offer-box"
        style={styles.box}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && w !== width) setWidth(w);
        }}
        onTouchStart={() => {
          dragged.current = false;
          setTouching(true);
        }}
        onTouchEnd={() => setTouching(false)}
        onTouchCancel={() => setTouching(false)}
      >
        <FlatList
          ref={list}
          testID="offer-list"
          data={offers}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(o) => String(o.id)}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          extraData={width}
          onScrollBeginDrag={() => {
            dragged.current = true;
            setTouching(true);
          }}
          onScrollEndDrag={() => setTouching(false)}
          onMomentumScrollEnd={settle}
          renderItem={({ item, index: i }) => {
            const uri = resolveMediaUrl(item.image_url);
            const linked = classifyLink(item.link_url) !== null;
            return (
              <Pressable
                accessibilityRole={linked ? "link" : "image"}
                accessibilityLabel={item.title}
                accessibilityState={{ disabled: !linked }}
                onPress={() => open(item.link_url)}
                style={{ width, aspectRatio: ASPECT }}
              >
                {uri ? (
                  <Image
                    source={{ uri }}
                    contentFit="cover"
                    priority={i === 0 ? "high" : "low"}
                    transition={150}
                    style={StyleSheet.absoluteFill}
                    accessible={false}
                  />
                ) : null}
                <View style={styles.caption} pointerEvents="none">
                  <Text style={styles.captionText} numberOfLines={1}>
                    {item.title}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
      {count > 1 ? (
        <View style={styles.dots}>
          {offers.map((o, i) => (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityLabel={`Go to offer ${i + 1}`}
              accessibilityState={{ selected: i === index }}
              onPress={() => goTo(i)}
              style={styles.dotHit}
            >
              <View style={[styles.dot, i === index && styles.dotOn]} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.sm },
  box: { width: "100%", aspectRatio: ASPECT, overflow: "hidden", borderRadius: radius.lg, backgroundColor: colors.surface },
  skeleton: { marginBottom: spacing.sm, backgroundColor: colors.border },
  caption: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.sm, backgroundColor: "rgba(15,23,42,0.45)" },
  captionText: { color: colors.white, fontSize: font.sm, fontWeight: "600" },
  dots: { flexDirection: "row", justifyContent: "center" },
  dotHit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.border },
  dotOn: { width: 24, backgroundColor: colors.green700 },
});
