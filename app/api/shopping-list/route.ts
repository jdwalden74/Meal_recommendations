import { ShoppingListData, RecipeData } from "@/lib/datalayer";
import { readJsonObject } from "@/lib/requestBody";
import { validateShoppingList } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";

// GET /api/shopping-list
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = new ShoppingListData();
  const lists = await data.getLists(userId);
  return NextResponse.json(lists);
}

// POST /api/shopping-list
// Body: { name: string, recipeId?: string, items?: ShoppingListItem[] }
// If recipeId is provided, pre-populates items from the recipe's ingredients.
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readJsonObject(req);
  if (body instanceof NextResponse) return body;
  const { name, recipeId, items } = body;

  let listItems = Array.isArray(items) ? items : [];
  const error = validateShoppingList({ name, items: listItems });
  if (error) return NextResponse.json({ error }, { status: 400 });

  if (recipeId && typeof recipeId === "string") {
    const recipeData = new RecipeData();
    const recipe = await recipeData.getRecipe(userId, recipeId);
    if (recipe) {
      listItems = recipe.ingredients.map((ing) => ({
        name: ing.name,
        amount: ing.amount,
        unit: ing.unit,
        checked: false,
        recipeId,
      }));
    }
  }

  const data = new ShoppingListData();
  const result = await data.createList({ userId, name: (name as string).trim(), items: listItems });
  return NextResponse.json({ insertedId: result.insertedId }, { status: 201 });
}
