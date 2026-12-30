/**
 *
 * Event doc: https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-lambda-proxy-integrations.html#api-gateway-simple-proxy-for-lambda-input-format
 * @param {Object} event - API Gateway Lambda Proxy Input Format
 *
 * Context doc: https://docs.aws.amazon.com/lambda/latest/dg/nodejs-prog-model-context.html 
 * @param {Object} context
 *
 * Return doc: https://docs.aws.amazon.com/apigateway/latest/developerguide/set-up-lambda-proxy-integrations.html
 * @returns {Object} object - API Gateway Lambda Proxy Output Format
 * 
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import { errorResponse, successResponse } from "./apiResponse.mjs";
import { requireTaskUser } from "./taskUser.mjs";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const ALLOW_METHODS = "OPTIONS,GET";

const encodeNextToken = (key) =>
  Buffer.from(JSON.stringify(key), "utf8").toString("base64url");

const decodeNextToken = (token) => {
  try {
    const key = JSON.parse(
      Buffer.from(token, "base64url").toString("utf8")
    );
    if (!key || typeof key !== "object" || Array.isArray(key)) {
      throw new Error("Invalid pagination token");
    }
    return key;
  } catch {
    throw new Error("Invalid pagination token");
  }
};

export const createHandler = ({
  dynamodb,
  tableName = process.env.TABLE_NAME ?? "tasks",
}) => async (event) => {
  try {
    const user = requireTaskUser(event);
    const id = event.pathParameters?.id;

    // GET /tasks/{id}: fetch one record
    if (id) {
      const result = await dynamodb.send(
        new GetCommand({ TableName: tableName, Key: { id } })
      );
      if (
        !result.Item ||
        result.Item.deletedAt ||
        result.Item.createdBy !== user.id
      ) {
        return errorResponse(
          404,
          `Task ${id} not found`,
          "NOT_FOUND",
          ALLOW_METHODS
        );
      }
      return successResponse(
        200,
        "Task retrieved successfully",
        result.Item,
        ALLOW_METHODS
      );
    }

    // GET /tasks: fetch one DynamoDB page
    const query = event.queryStringParameters ?? {};
    const requestedLimit = query.limit;
    const limit =
      requestedLimit === undefined
        ? DEFAULT_LIMIT
        : Number.parseInt(requestedLimit, 10);

    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > MAX_LIMIT ||
      (requestedLimit !== undefined && String(limit) !== requestedLimit)
    ) {
      return errorResponse(
        400,
        `limit must be an integer from 1 to ${MAX_LIMIT}`,
        "VALIDATION_ERROR",
        ALLOW_METHODS,
        [
          {
            code: "VALIDATION_ERROR",
            field: "limit",
            message: `limit must be an integer from 1 to ${MAX_LIMIT}`,
          },
        ]
      );
    }

    let exclusiveStartKey;
    if (query.nextToken) {
      try {
        exclusiveStartKey = decodeNextToken(query.nextToken);
      } catch {
        return errorResponse(
          400,
          "nextToken is invalid",
          "VALIDATION_ERROR",
          ALLOW_METHODS,
          [
            {
              code: "VALIDATION_ERROR",
              field: "nextToken",
              message: "nextToken is invalid",
            },
          ]
        );
      }
    }

    const result = await dynamodb.send(
      new ScanCommand({
        TableName: tableName,
        Limit: limit,
        ExclusiveStartKey: exclusiveStartKey,
        Select: "ALL_ATTRIBUTES",
        FilterExpression:
          "#createdBy = :createdBy AND attribute_not_exists(deletedAt)",
        ExpressionAttributeNames: {
          "#createdBy": "createdBy",
        },
        ExpressionAttributeValues: {
          ":createdBy": user.id,
        },
      })
    );

    return successResponse(
      200,
      "Tasks retrieved successfully",
      {
        items: result.Items ?? [],
        nextToken: result.LastEvaluatedKey
          ? encodeNextToken(result.LastEvaluatedKey)
          : null,
      },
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
    console.error("getTasks failed", err);
    return errorResponse(
      500,
      "Internal server error",
      "INTERNAL_SERVER_ERROR",
      ALLOW_METHODS
    );
  }
};

export const handler = createHandler({ dynamodb: client });
