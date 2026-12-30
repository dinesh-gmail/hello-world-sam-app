import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { requireTaskUser } from "./taskUser.mjs";
import { errorResponse, successResponse } from "./apiResponse.mjs";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE_NAME = process.env.TABLE_NAME ?? "tasks";
const ALLOW_METHODS = "OPTIONS,GET,POST,PUT,DELETE";

export const handler = async (event) => {
  try {
    const user = requireTaskUser(event);
    const id = event.pathParameters?.id;
    if (!id) {
      return errorResponse(
        400,
        "Task id is required",
        "VALIDATION_ERROR",
        ALLOW_METHODS
      );
    }

    await client.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { id },
        UpdateExpression:
          "SET #status = :status, #deletedBy = :deletedBy, #deletedByName = :deletedByName, #deletedAt = :deletedAt",
        ExpressionAttributeNames: {
          "#status": "status",
          "#deletedBy": "deletedBy",
          "#deletedByName": "deletedByName",
          "#deletedAt": "deletedAt",
        },
        ExpressionAttributeValues: {
          ":status": "deleted",
          ":deletedBy": user.id,
          ":deletedByName": user.name,
          ":deletedAt": new Date().toISOString(),
        },
        ConditionExpression:
          "attribute_exists(id) AND (attribute_not_exists(#deletedAt))",
      })
    );

    return successResponse(
      200,
      "Task deleted successfully",
      { id },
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
    if (err.name === "ConditionalCheckFailedException") {
      return errorResponse(
        404,
        "Task not found",
        "NOT_FOUND",
        ALLOW_METHODS
      );
    }
    console.error("deleteTask failed", err);
    return errorResponse(
      500,
      "Internal server error",
      "INTERNAL_SERVER_ERROR",
      ALLOW_METHODS
    );
  }
};
