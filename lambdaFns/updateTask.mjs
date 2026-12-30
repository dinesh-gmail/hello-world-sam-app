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

    const title =
      typeof body?.title === "string" ? body.title.trim() : undefined;
    const description =
      typeof body?.description === "string" ? body.description : undefined;
    const status =
      typeof body?.status === "string" ? body.status.trim() : undefined;

    if (title !== undefined && (!title || title.length > 200)) {
      return errorResponse(
        400,
        "title must be 1 to 200 characters",
        "VALIDATION_ERROR",
        ALLOW_METHODS,
        [
          {
            code: "VALIDATION_ERROR",
            field: "title",
            message: "title must be 1 to 200 characters",
          },
        ]
      );
    }

    const values = {};
    const expressions = [];
    if (title !== undefined) {
      expressions.push("#title = :title");
      values[":title"] = title;
    }
    if (description !== undefined) {
      expressions.push("#description = :description");
      values[":description"] = description.slice(0, 2000);
    }
    if (status !== undefined) {
      expressions.push("#status = :status");
      values[":status"] = status;
    }
    expressions.push("#updatedBy = :updatedBy");
    values[":updatedBy"] = user.id;
    expressions.push("#updatedByName = :updatedByName");
    values[":updatedByName"] = user.name;
    expressions.push("#updatedAt = :updatedAt");
    values[":updatedAt"] = new Date().toISOString();

    if (expressions.length === 0) {
      return errorResponse(
        400,
        "At least one supported field must be provided",
        "VALIDATION_ERROR",
        ALLOW_METHODS
      );
    }

    const result = await client.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { id },
        UpdateExpression: `SET ${expressions.join(", ")}`,
        ExpressionAttributeNames: {
          "#title": "title",
          "#description": "description",
          "#status": "status",
          "#updatedBy": "updatedBy",
          "#updatedByName": "updatedByName",
          "#updatedAt": "updatedAt",
          "#deletedAt": "deletedAt",
        },
        ExpressionAttributeValues: values,
        ConditionExpression:
          "attribute_exists(id) AND (attribute_not_exists(#deletedAt))",
        ReturnValues: "ALL_NEW",
      })
    );

    return successResponse(
      200,
      "Task updated successfully",
      result.Attributes,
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
