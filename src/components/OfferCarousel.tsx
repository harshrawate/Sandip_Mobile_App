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
import { classifyLink, toAppRoute } from "../lib/links";
import { colors, font, radius, spacing } from "../theme";
import { useReduceMotion } from "./Loader";

export const OFFER_INTERVAL_MS = 4000;
const ASPECT = 16 / 7;
const MAX_W = 720;
const SCROLL_IDLE_MS = 150;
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
  const programmatic = useRef(false);
  const progTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const count = offers?.length ?? 0;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(!isBackground(s)));
    return () => sub?.remove();
  }, []);

  useEffect(
    () => () => {
      if (progTimer.current) clearTimeout(progTimer.current);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    },
    [],
  );

  /** Scroll without the resulting scroll events being mistaken for a user drag. */
  const scrollTo = useCallback((i: number, animated: boolean) => {
    programmatic.current = true;
    if (progTimer.current) clearTimeout(progTimer.current);
    progTimer.current = setTimeout(() => (programmatic.current = false), animated ? 700 : 80);
    try {
      list.current?.scrollToIndex({ index: i, animated });
    } catch {
      /* list not laid out yet */
    }
  }, []);

  const goTo = useCallback(
    (i: number) => {
      if (count === 0) return;
      const next = ((i % count) + count) % count;
      setIndex(next);
      scrollTo(next, !reduce);
    },
    [count, reduce, scrollTo],
  );

  const indexRef = useRef(index);
  indexRef.current = index;
  const firstWidth = useRef(true);
  useEffect(() => {
    if (firstWidth.current) {
      firstWidth.current = false;
      return;
    }
    scrollTo(indexRef.current, false); // keep the current slide aligned after a resize/rotation
  }, [width, scrollTo]);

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
    if (kind === "internal") {
      const route = toAppRoute(link);
      if (route) router.push(route as Href);
    } else Linking.openURL(link.trim()).catch(() => undefined);
  };

  const syncIndex = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i >= 0 && i < count && i !== index) setIndex(i);
  };

  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    syncIndex(e);
    setTouching(false);
  };

  // react-native-web only emits onScroll: a scroll we did not start is a user drag.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (programmatic.current) return;
    syncIndex(e);
    dragged.current = true;
    setTouching(true);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setTouching(false), SCROLL_IDLE_MS);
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
          scrollEventThrottle={16}
          onScroll={onScroll}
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
                onPressIn={() => {
                  dragged.current = false;
                }}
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
  wrap: { marginBottom: spacing.sm, width: "100%", maxWidth: MAX_W, alignSelf: "center" },
  box: { width: "100%", aspectRatio: ASPECT, overflow: "hidden", borderRadius: radius.lg, backgroundColor: colors.surface },
  skeleton: { marginBottom: spacing.sm, backgroundColor: colors.border },
  caption: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.sm, backgroundColor: "rgba(15,23,42,0.45)" },
  captionText: { color: colors.white, fontSize: font.sm, fontWeight: "600" },
  dots: { flexDirection: "row", justifyContent: "center" },
  dotHit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.border },
  dotOn: { width: 24, backgroundColor: colors.green700 },
});
