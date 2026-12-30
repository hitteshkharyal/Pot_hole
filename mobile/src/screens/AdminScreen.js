import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApi } from "../services/api";

export default function AdminScreen() {
  const [requests, setRequests] = useState([]);
  const [mlStatus, setMlStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [reqRes, mlRes] = await Promise.all([
        mobileApi.getAdminRequests("all"),
        mobileApi.getMlStatus(),
      ]);
      setRequests(reqRes.requests || []);
      setMlStatus(mlRes);
    } catch (err) {
      Alert.alert("Load Error", err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReview = async (id, action) => {
    try {
      await mobileApi.reviewAdminRequest(id, action, `Admin marked ${action}`);
      loadData();
    } catch (err) {
      Alert.alert("Error", err.message);
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      const res = await mobileApi.retrainMl();
      Alert.alert(
        "ML Model Retrained",
        `Accuracy: ${((res.metrics?.accuracy || 0) * 100).toFixed(1)}%`
      );
      loadData();
    } catch (err) {
      Alert.alert("Retrain Error", err.message);
    } finally {
      setRetraining(false);
    }
  };

  const metrics = mlStatus?.metrics || {};
  const feedback = mlStatus?.feedback || {};

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={loadData} tintColor="#f59e0b" />
        }
      >
        <Text style={styles.heading}>Admin & ML Health</Text>
        <Text style={styles.sub}>
          Storage: {mlStatus?.storage_mode || "..."} • ML:{" "}
          {mlStatus?.reachable ? "Online" : "Offline"}
        </Text>

        {/* ML Health Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Classifier Health</Text>
          <View style={styles.grid}>
            <View style={styles.statBox}>
              <Text style={styles.statLbl}>Accuracy</Text>
              <Text style={[styles.statVal, { color: "#34d399" }]}>
                {metrics.accuracy != null ? `${(metrics.accuracy * 100).toFixed(1)}%` : "—"}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLbl}>F1 Macro</Text>
              <Text style={[styles.statVal, { color: "#38bdf8" }]}>
                {metrics.f1_macro != null ? `${(metrics.f1_macro * 100).toFixed(1)}%` : "—"}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLbl}>Verified</Text>
              <Text style={styles.statVal}>{feedback.total_verified_samples ?? 0}</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statLbl}>Fake Votes</Text>
              <Text style={[styles.statVal, { color: "#f43f5e" }]}>
                {feedback.fake_feedback_count ?? 0}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={[styles.retrainBtn, retraining && { opacity: 0.6 }]}
            onPress={handleRetrain}
            disabled={retraining}
          >
            {retraining ? (
              <ActivityIndicator color="#020617" />
            ) : (
              <Text style={styles.retrainText}>Retrain ML Model Now</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Removal Request Queue */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Removal & Fake Queue ({requests.length})
          </Text>
          {requests.length === 0 ? (
            <Text style={styles.empty}>No removal requests yet.</Text>
          ) : (
            requests.map((r) => (
              <View key={r.id} style={styles.reqItem}>
                <View style={styles.reqTop}>
                  <Text style={styles.reqReason}>{String(r.reason).toUpperCase()}</Text>
                  <Text style={styles.reqStatus}>{String(r.status).toUpperCase()}</Text>
                </View>
                <Text style={styles.reqNote}>{r.admin_note || "User report"}</Text>
                {r.status === "pending" && (
                  <View style={styles.reqBtns}>
                    <TouchableOpacity
                      style={[styles.reqBtn, styles.approve]}
                      onPress={() => handleReview(r.id, "approved")}
                    >
                      <Text style={styles.reqBtnText}>Approve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.reqBtn, styles.reject]}
                      onPress={() => handleReview(r.id, "rejected")}
                    >
                      <Text style={styles.reqBtnText}>Reject</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#020617" },
  container: { padding: 16, paddingTop: 46, paddingBottom: 90 },
  heading: { color: "#f8fafc", fontSize: 22, fontWeight: "900" },
  sub: { color: "#94a3b8", fontSize: 12, marginTop: 3, marginBottom: 16 },
  card: {
    backgroundColor: "#0f172a",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: { color: "#f8fafc", fontSize: 15, fontWeight: "800", marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  statBox: {
    width: "48%",
    backgroundColor: "#020617",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 12,
  },
  statLbl: { color: "#64748b", fontSize: 11, fontWeight: "600" },
  statVal: { color: "#f8fafc", fontSize: 20, fontWeight: "900", marginTop: 2 },
  retrainBtn: {
    backgroundColor: "#f59e0b",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  retrainText: { color: "#020617", fontSize: 14, fontWeight: "800" },
  empty: { color: "#64748b", fontSize: 13, textAlign: "center", paddingVertical: 14 },
  reqItem: {
    backgroundColor: "#020617",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1e293b",
    padding: 12,
    marginBottom: 8,
  },
  reqTop: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  reqReason: { color: "#fb7185", fontSize: 11, fontWeight: "800" },
  reqStatus: { color: "#fcd34d", fontSize: 11, fontWeight: "700" },
  reqNote: { color: "#cbd5e1", fontSize: 12, marginBottom: 8 },
  reqBtns: { flexDirection: "row", gap: 8 },
  reqBtn: { flex: 1, borderRadius: 9, paddingVertical: 8, alignItems: "center" },
  approve: { backgroundColor: "#059669" },
  reject: { backgroundColor: "#e11d48" },
  reqBtnText: { color: "#fff", fontSize: 12, fontWeight: "800" },
});
