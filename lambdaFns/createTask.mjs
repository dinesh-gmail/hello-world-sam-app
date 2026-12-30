import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { requireTaskUser } from "./taskUser.mjs";
import { errorResponse, successResponse } from "./apiResponse.mjs";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE_NAME = process.env.TABLE_NAME ?? "tasks";
const ALLOW_METHODS = "OPTIONS,GET,POST,PUT,DELETE";

export const handler = async (event) => {
  console.log("body received:", event.body, "isBase64Encoded:", event.isBase64Encoded);

  try {
    const user = requireTaskUser(event);

    // Parse the JSON body
    let body;
    try {
      body = JSON.parse(event.body ?? "");
    } catch {
      return errorResponse(
        400,
        "Request body must be valid JSON",
        "VALIDATION_ERROR",
        ALLOW_METHODS
      );
    }

    // Validate input
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 200) {
      return errorResponse(
        400,
        "title is required and must be 1 to 200 characters",
        "VALIDATION_ERROR",
        ALLOW_METHODS,
        [
          {
            code: "VALIDATION_ERROR",
            field: "title",
            message: "title is required and must be 1 to 200 characters",
          },
        ]
      );
    }
    const description =
      typeof body.description === "string" ? body.description.slice(0, 2000) : "";

    // Build the item; only allow known fields from the client
    const item = {
      id: randomUUID(),
      title,
      description,
      status: "open",
      createdBy: user.id,
      createdByName: user.name,
      createdAt: new Date().toISOString(),
    };

    // Never overwrite an existing record
    await client.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: item,
        ConditionExpression: "attribute_not_exists(id)",
      })
    );

    return successResponse(
      201,
      "Task created successfully",
      item,
      ALLOW_METHODS
    );
  } catch (err) {
    if (err.message === "Task user is missing") {
      return errorResponse(
        401,
        "Unauthorized",
        "UNAUTHORIZED",
        ALLOW_METHODS
      );
    }
    console.error("createTask failed", err);
    return errorResponse(
      500,
      "Internal server error",
      "INTERNAL_SERVER_ERROR",
      ALLOW_METHODS
    );
  }
};
