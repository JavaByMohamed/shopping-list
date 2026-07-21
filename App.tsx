import * as Clipboard from "expo-clipboard";
import { StatusBar } from "expo-status-bar";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";

import { useSharedList, type HouseholdCatalogEntry } from "./src/hooks/useSharedList";
import type { GroceryItem, Unit } from "./src/types";

const units: Unit[] = ["piece", "liter", "kg"];
const PLACEHOLDER_COLOR = "#7d8798";
const DOWNLOAD_LINKS = {
  ios: "https://example.com/ios-download",
  androidApk:
    "https://expo.dev/accounts/mohamedabdelmonem/projects/shared-grocery-list/builds/6b7cdc12-c859-48d2-a5d3-2b7fadf7dbb1"
};

function getErrorMessage(error: unknown, fallback: string) {
  if (typeof error === "object" && error !== null && "message" in error) {
    const maybeMessage = (error as { message?: unknown }).message;
    if (typeof maybeMessage === "string" && maybeMessage.trim().length > 0) {
      return maybeMessage;
    }
  }
  return fallback;
}

async function openExternalLink(url: string, label: string) {
  const canOpen = await Linking.canOpenURL(url);
  if (!canOpen) {
    Alert.alert("Unavailable", `${label} link is not available yet.`);
    return;
  }
  await Linking.openURL(url);
}

function UnitPicker({
  value,
  onChange
}: {
  value: Unit;
  onChange: (unit: Unit) => void;
}) {
  return (
    <View style={styles.unitRow}>
      {units.map((unit) => (
        <Pressable
          key={unit}
          onPress={() => onChange(unit)}
          style={[styles.unitChip, value === unit && styles.unitChipActive]}
        >
          <Text style={[styles.unitChipText, value === unit && styles.unitChipTextActive]}>
            {unit}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function GroceryRow({ item, onRemove }: { item: GroceryItem; onRemove: (id: string) => void }) {
  return (
    <View style={styles.itemRow}>
      <View>
        <Text style={styles.itemName}>{item.name}</Text>
        <Text style={styles.itemMeta}>
          {item.amount} {item.unit} • Added by {item.added_by}
        </Text>
      </View>
      <Pressable style={styles.deleteButton} onPress={() => onRemove(item.id)}>
        <Text style={styles.deleteButtonText}>Remove</Text>
      </Pressable>
    </View>
  );
}

export default function App() {
  const {
    ready,
    loading,
    householdId,
    householdCode,
    householdName,
    catalog,
    startupError,
    items,
    createHousehold,
    joinHousehold,
    rejoinCatalogHousehold,
    removeCatalogHousehold,
    renameHousehold,
    addItem,
    removeItem,
    leaveHousehold
  } = useSharedList();

  const [memberName, setMemberName] = useState("");
  const [newHouseholdName, setNewHouseholdName] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [renameHouseholdName, setRenameHouseholdName] = useState("");
  const [itemName, setItemName] = useState("");
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<Unit>("piece");

  const canJoinHousehold = memberName.trim().length > 1;
  const canCreateHousehold = canJoinHousehold && newHouseholdName.trim().length > 1;
  const canAddItem = itemName.trim().length > 0 && Number(amount) > 0;

  const householdCodeLabel = useMemo(() => {
    if (!householdCode) {
      return "";
    }
    return `Household code: ${householdCode}`;
  }, [householdCode]);

  const onCreateHousehold = async () => {
    try {
      const code = await createHousehold(memberName.trim(), newHouseholdName.trim(), customCode.trim());
      Alert.alert("Household created", `Share this code with house members:\n${code}`);
      setJoinCode(code);
      setNewHouseholdName("");
      setCustomCode("");
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Unable to create household."));
    }
  };

  const onJoinHousehold = async () => {
    if (!joinCode.trim()) {
      Alert.alert("Missing code", "Please enter a household code.");
      return;
    }
    try {
      await joinHousehold(joinCode.trim(), memberName.trim());
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Unable to join household."));
    }
  };

  const onAddItem = async () => {
    try {
      await addItem(itemName.trim(), Number(amount), unit);
      setItemName("");
      setAmount("");
      setUnit("piece");
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Unable to add item."));
    }
  };

  const onRemoveItem = async (id: string) => {
    try {
      await removeItem(id);
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Unable to remove item."));
    }
  };

  const onCopyCode = async () => {
    if (!householdCode) {
      return;
    }
    await Clipboard.setStringAsync(householdCode);
    Alert.alert("Copied", "Household code copied to clipboard.");
  };

  const onRejoinCatalog = async (entry: HouseholdCatalogEntry) => {
    try {
      const preferredName = memberName.trim() || entry.lastMemberName;
      await rejoinCatalogHousehold(entry, preferredName);
      setJoinCode(entry.householdCode);
      if (!memberName.trim()) {
        setMemberName(preferredName);
      }
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Unable to rejoin household."));
    }
  };

  const onRemoveCatalog = async (entry: HouseholdCatalogEntry) => {
    await removeCatalogHousehold(entry.householdCode);
  };

  const onRenameHousehold = async () => {
    try {
      await renameHousehold(renameHouseholdName.trim());
      setRenameHouseholdName("");
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Unable to rename household."));
    }
  };

  const onDownloadIos = async () => {
    await openExternalLink(DOWNLOAD_LINKS.ios, "iOS");
  };

  const onDownloadAndroid = async () => {
    await openExternalLink(DOWNLOAD_LINKS.androidApk, "Android APK");
  };

  if (!ready) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={[styles.screenFrame, styles.centered]}>
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.screenFrame}>
        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            automaticallyAdjustKeyboardInsets
          >
            <Text style={styles.title}>Shared Grocery List</Text>
            {startupError ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorTitle}>Connection issue</Text>
                <Text style={styles.errorText}>{startupError}</Text>
              </View>
            ) : null}
            <View style={styles.downloadCard}>
              <Text style={styles.downloadTitle}>Download app</Text>
              <Text style={styles.downloadSubtitle}>Install directly from your links.</Text>
              <Pressable style={styles.secondaryButton} onPress={onDownloadIos}>
                <Text style={styles.secondaryButtonText}>Download for iOS</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={onDownloadAndroid}>
                <Text style={styles.secondaryButtonText}>Download Android APK</Text>
              </Pressable>
            </View>
            {!householdId ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Join your house</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Your name"
                  placeholderTextColor={PLACEHOLDER_COLOR}
                  autoCapitalize="words"
                  value={memberName}
                  onChangeText={setMemberName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Household/room name (for creating)"
                  placeholderTextColor={PLACEHOLDER_COLOR}
                  autoCapitalize="words"
                  value={newHouseholdName}
                  onChangeText={setNewHouseholdName}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Custom household code (optional)"
                  placeholderTextColor={PLACEHOLDER_COLOR}
                  autoCapitalize="characters"
                  value={customCode}
                  onChangeText={setCustomCode}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Household code (to join)"
                  placeholderTextColor={PLACEHOLDER_COLOR}
                  autoCapitalize="characters"
                  value={joinCode}
                  onChangeText={setJoinCode}
                />
                <Pressable
                  disabled={!canCreateHousehold || loading}
                  onPress={onCreateHousehold}
                  style={[styles.primaryButton, (!canCreateHousehold || loading) && styles.disabledButton]}
                >
                  <Text style={styles.primaryButtonText}>Create household</Text>
                </Pressable>
                <Pressable
                  disabled={!canJoinHousehold || loading}
                  onPress={onJoinHousehold}
                  style={[styles.secondaryButton, (!canJoinHousehold || loading) && styles.disabledButton]}
                >
                  <Text style={styles.secondaryButtonText}>Join household</Text>
                </Pressable>
                {catalog.length > 0 ? (
                  <View style={styles.catalogSection}>
                    <Text style={styles.catalogTitle}>Previously joined</Text>
                    {catalog.map((entry) => (
                      <View key={entry.householdCode} style={styles.catalogRow}>
                        <View style={styles.catalogInfo}>
                          <Text style={styles.catalogName}>{entry.householdName}</Text>
                          <Text style={styles.catalogCode}>{entry.householdCode}</Text>
                          <Text style={styles.catalogMeta}>Last name: {entry.lastMemberName}</Text>
                        </View>
                        <View style={styles.catalogActions}>
                          <Pressable style={styles.catalogActionButton} onPress={() => onRejoinCatalog(entry)}>
                            <Text style={styles.catalogActionText}>Rejoin</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.catalogActionButton, styles.catalogRemoveButton]}
                            onPress={() => onRemoveCatalog(entry)}
                          >
                            <Text style={[styles.catalogActionText, styles.catalogRemoveText]}>Remove</Text>
                          </Pressable>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={styles.content}>
                <View style={styles.card}>
                  <Text style={styles.householdName}>{householdName ?? "Household"}</Text>
                  <Text style={styles.householdCode}>{householdCodeLabel}</Text>
                  <Text style={styles.helperText}>Share this code with your house members.</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Rename household"
                    placeholderTextColor={PLACEHOLDER_COLOR}
                    autoCapitalize="words"
                    value={renameHouseholdName}
                    onChangeText={setRenameHouseholdName}
                  />
                  <Pressable
                    style={[styles.secondaryButton, renameHouseholdName.trim().length < 2 && styles.disabledButton]}
                    disabled={renameHouseholdName.trim().length < 2}
                    onPress={onRenameHousehold}
                  >
                    <Text style={styles.secondaryButtonText}>Rename household</Text>
                  </Pressable>
                  <Pressable style={styles.copyButton} onPress={onCopyCode}>
                    <Text style={styles.copyButtonText}>Copy code</Text>
                  </Pressable>
                  <Pressable style={styles.linkButton} onPress={leaveHousehold}>
                    <Text style={styles.linkButtonText}>Leave household</Text>
                  </Pressable>
                </View>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Add item</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Product name"
                    placeholderTextColor={PLACEHOLDER_COLOR}
                    value={itemName}
                    onChangeText={setItemName}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Amount"
                    placeholderTextColor={PLACEHOLDER_COLOR}
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={setAmount}
                  />
                  <UnitPicker value={unit} onChange={setUnit} />
                  <Pressable
                    disabled={!canAddItem}
                    onPress={onAddItem}
                    style={[styles.primaryButton, !canAddItem && styles.disabledButton]}
                  >
                    <Text style={styles.primaryButtonText}>Add to shared list</Text>
                  </Pressable>
                </View>
                <View style={styles.listContainer}>
                  <Text style={styles.sectionTitle}>Live shared list</Text>
                  {items.length === 0 ? (
                    <Text style={styles.helperText}>No items yet. Add the first one.</Text>
                  ) : (
                    items.map((item) => (
                      <GroceryRow key={item.id} item={item} onRemove={onRemoveItem} />
                    ))
                  )}
                </View>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#e6ebf5",
    padding: 10
  },
  screenFrame: {
    flex: 1,
    backgroundColor: "#f6f8fc",
    borderRadius: 18,
    overflow: "hidden",
    paddingHorizontal: 16,
    paddingTop: 8
  },
  keyboardAvoiding: {
    flex: 1
  },
  scrollContent: {
    paddingBottom: 24
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    paddingTop: 18
  },
  content: {
    gap: 10,
    flex: 1
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e6ebf3"
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 8
  },
  downloadCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e6ebf3",
    marginBottom: 10
  },
  downloadTitle: {
    fontSize: 17,
    fontWeight: "600"
  },
  downloadSubtitle: {
    color: "#5c667a",
    marginTop: 2,
    marginBottom: 8
  },
  errorCard: {
    backgroundColor: "#fff4f3",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#ffc8c4",
    marginBottom: 10
  },
  errorTitle: {
    color: "#a61717",
    fontWeight: "700"
  },
  errorText: {
    color: "#7f2626",
    marginTop: 4
  },
  input: {
    borderWidth: 1,
    borderColor: "#d2d9e6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    backgroundColor: "#ffffff",
    color: "#1f2937"
  },
  primaryButton: {
    borderRadius: 10,
    backgroundColor: "#3257e8",
    paddingVertical: 12,
    marginTop: 4
  },
  primaryButtonText: {
    color: "#ffffff",
    textAlign: "center",
    fontWeight: "600"
  },
  secondaryButton: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#3257e8",
    paddingVertical: 12,
    marginTop: 8
  },
  secondaryButtonText: {
    color: "#3257e8",
    textAlign: "center",
    fontWeight: "600"
  },
  disabledButton: {
    opacity: 0.5
  },
  householdCode: {
    fontWeight: "600"
  },
  householdName: {
    fontWeight: "700",
    fontSize: 18
  },
  helperText: {
    color: "#5c667a",
    marginTop: 4
  },
  listContainer: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderColor: "#e6ebf3",
    borderWidth: 1,
    padding: 12
  },
  itemRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#edf1f8",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  itemName: {
    fontWeight: "600",
    fontSize: 15
  },
  itemMeta: {
    color: "#6e7a91",
    marginTop: 2
  },
  deleteButton: {
    borderWidth: 1,
    borderColor: "#ef5350",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  deleteButtonText: {
    color: "#ef5350",
    fontWeight: "500"
  },
  unitRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8
  },
  unitChip: {
    borderWidth: 1,
    borderColor: "#c8d2e4",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  unitChipActive: {
    backgroundColor: "#3257e8",
    borderColor: "#3257e8"
  },
  unitChipText: {
    color: "#3c4860",
    textTransform: "capitalize"
  },
  unitChipTextActive: {
    color: "#ffffff"
  },
  linkButton: {
    marginTop: 8
  },
  linkButtonText: {
    color: "#3257e8",
    fontWeight: "600"
  },
  copyButton: {
    marginTop: 8,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#3257e8",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  copyButtonText: {
    color: "#3257e8",
    fontWeight: "600"
  },
  catalogSection: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#edf1f8",
    paddingTop: 12,
    gap: 8
  },
  catalogTitle: {
    fontSize: 16,
    fontWeight: "600"
  },
  catalogRow: {
    borderWidth: 1,
    borderColor: "#e6ebf3",
    borderRadius: 10,
    padding: 10,
    gap: 8
  },
  catalogInfo: {
    gap: 2
  },
  catalogCode: {
    fontWeight: "700"
  },
  catalogName: {
    fontWeight: "600"
  },
  catalogMeta: {
    color: "#6e7a91"
  },
  catalogActions: {
    flexDirection: "row",
    gap: 8
  },
  catalogActionButton: {
    borderWidth: 1,
    borderColor: "#3257e8",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  catalogActionText: {
    color: "#3257e8",
    fontWeight: "600"
  },
  catalogRemoveButton: {
    borderColor: "#ef5350"
  },
  catalogRemoveText: {
    color: "#ef5350"
  }
});
