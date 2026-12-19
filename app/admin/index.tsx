import * as Linking from "expo-linking";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApi } from "../../src/api/ApiProvider";
import type { DashboardStats } from "../../src/api/types";
import { useCatalogChanged } from "../../src/admin/catalogUi";
import { formatWhen, StatusBadge } from "../../src/admin/bookingUi";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { EmptyState } from "../../src/components/EmptyState";
import { ErrorRetry } from "../../src/components/ErrorRetry";
import { SkeletonRows } from "../../src/components/Loader";
import { useFetch } from "../../src/hooks/useFetch";
import { errorMessage } from "../../src/lib/errors";
import { formatINR } from "../../src/lib/format";
import { phoneLinks } from "../../src/lib/links";
import { colors, font, spacing } from "../../src/theme";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card style={styles.stat} accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{String(value)}</Text>
    </Card>
  );
}

export default function Dashboard() {
  const api = useApi();
  const { data, loading, error, reload } = useFetch(() => api.get<DashboardStats>("/api/admin/dashboard"), [api]);
  useCatalogChanged(reload); // any admin save/delete elsewhere can change these numbers
  const [refreshing, setRefreshing] = useState(false);

  let body;
  if (error && !data) body = <ErrorRetry message={errorMessage(error, "Could not load dashboard.")} onRetry={reload} />;
  else if (!data) body = <SkeletonRows count={5} />;
  else
    body = (
      <>
        <View style={styles.grid}>
          <Stat label="New bookings today" value={data.new_bookings_today} />
          <Stat label="Bookings waiting" value={data.bookings_waiting} />
          <Stat label="Total dues" value={formatINR(data.total_dues)} />
          <Stat label="Stock-in this month" value={formatINR(data.stock_in_this_month)} />
          <Stat label="Invoices this month" value={formatINR(data.invoices_this_month)} />
        </View>
        <Text accessibilityRole="header" style={styles.section}>
          Latest bookings
        </Text>
        {data.latest_bookings.length === 0 ? (
          <EmptyState title="No bookings yet" />
        ) : (
          data.latest_bookings.map((b) => (
            <Card key={b.id} style={styles.row}>
              <View style={styles.rowMain}>
                <Text style={styles.name}>{b.name}</Text>
                <Text style={styles.sub} numberOfLines={1}>{b.product_name ?? "No product"}</Text>
                <Text style={styles.sub}>{formatWhen(b.created_at)}</Text>
                <StatusBadge status={b.status} />
              </View>
              <Button
                title="Call"
                variant="secondary"
                compact
                accessibilityLabel={`Call ${b.name}`}
                onPress={() => Linking.openURL(phoneLinks(b.phone).tel).catch(() => undefined)}
              />
            </Card>
          ))
        )}
      </>
    );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing && loading}
            onRefresh={() => {
              setRefreshing(true);
              reload();
            }}
            colors={[colors.green700]}
          />
        }
      >
        <Text accessibilityRole="header" style={styles.title}>
          Dashboard
        </Text>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, gap: spacing.md },
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  stat: { flexGrow: 1, flexBasis: "45%", gap: spacing.xs },
  statLabel: { fontSize: font.sm, color: colors.muted },
  statValue: { fontSize: font.xl, fontWeight: "700", color: colors.ink },
  section: { fontSize: font.lg, fontWeight: "700", color: colors.ink, marginTop: spacing.md },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  rowMain: { flex: 1, gap: 2 },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted },
});
