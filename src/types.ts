export type Unit = "piece" | "liter" | "kg";

export type GroceryItem = {
  id: string;
  household_id: string;
  name: string;
  amount: number;
  unit: Unit;
  added_by: string;
  created_at: string;
};

