import { createHandler } from '../../getTasks.mjs';
import { expect } from 'chai';

describe('getTasks', function () {
    it('returns one DynamoDB page with a next token', async () => {
        const calls = [];
        const dynamodb = {
            send: async (command) => {
                calls.push(command);
                return {
                    Items: [{
                        id: '1',
                        title: 'Task',
                        description: 'Description',
                        status: 'open',
                        createdBy: 'user-1',
                        createdByName: 'User',
                        createdAt: '2026-01-01T00:00:00.000Z',
                        updatedBy: 'user-2',
                        updatedByName: 'Other User',
                        updatedAt: '2026-01-02T00:00:00.000Z',
                    }],
                    LastEvaluatedKey: { id: '1' },
                };
            },
        };
        const handler = createHandler({ dynamodb, tableName: 'test-table' });
        const event = {
            pathParameters: null,
            queryStringParameters: { limit: '10' },
            requestContext: {
                authorizer: { claims: { sub: 'user-1' } },
            },
        };

        const result = await handler(event);
        const body = JSON.parse(result.body);

        expect(result.statusCode).to.equal(200);
        expect(body.success).to.equal(true);
        expect(body.message).to.equal('Tasks retrieved successfully');
        expect(body.errors).to.deep.equal([]);
        expect(body.data.items).to.deep.equal([{
            id: '1',
            title: 'Task',
            description: 'Description',
            status: 'open',
            createdBy: 'user-1',
            createdByName: 'User',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedBy: 'user-2',
            updatedByName: 'Other User',
            updatedAt: '2026-01-02T00:00:00.000Z',
        }]);
        expect(body.data.nextToken).to.be.a('string');
        expect(calls).to.have.length(1);
        expect(calls[0].input.TableName).to.equal('test-table');
        expect(calls[0].input.Limit).to.equal(10);
        expect(calls[0].input.Select).to.equal('ALL_ATTRIBUTES');
        expect(calls[0].input.ExpressionAttributeValues[':createdBy']).to.equal('user-1');
    });

    it('uses a next token as the exclusive start key', async () => {
        let command;
        const dynamodb = {
            send: async (sentCommand) => {
                command = sentCommand;
                return { Items: [{ id: '2' }] };
            },
        };
        const handler = createHandler({ dynamodb, tableName: 'test-table' });
        const nextToken = Buffer.from(JSON.stringify({ id: '1' })).toString('base64url');

        const result = await handler({
            pathParameters: null,
            queryStringParameters: { nextToken },
            requestContext: {
                authorizer: { claims: { sub: 'user-1' } },
            },
        });

        expect(result.statusCode).to.equal(200);
        expect(command.input.ExclusiveStartKey).to.deep.equal({ id: '1' });
    });

    it('rejects an invalid limit', async () => {
        const handler = createHandler({
            dynamodb: { send: async () => ({ Items: [] }) },
            tableName: 'test-table',
        });

        const result = await handler({
            pathParameters: null,
            queryStringParameters: { limit: '0' },
            requestContext: {
                authorizer: { claims: { sub: 'user-1' } },
            },
        });
        const body = JSON.parse(result.body);

        expect(result.statusCode).to.equal(400);
        expect(body.success).to.equal(false);
        expect(body.data).to.equal(null);
        expect(body.errors[0].code).to.equal('VALIDATION_ERROR');
    });

    it('returns one task when an id is provided', async () => {
        const dynamodb = {
            send: async () => ({ Item: { id: 'task-1', createdBy: 'user-1' } }),
        };
        const handler = createHandler({ dynamodb, tableName: 'test-table' });

        const result = await handler({
            pathParameters: { id: 'task-1' },
            requestContext: {
                authorizer: { claims: { sub: 'user-1' } },
            },
        });
        const body = JSON.parse(result.body);

        expect(result.statusCode).to.equal(200);
        expect(body.success).to.equal(true);
        expect(body.data).to.deep.equal({ id: 'task-1', createdBy: 'user-1' });
    });

    it('returns 404 when a task does not exist', async () => {
        const dynamodb = {
            send: async () => ({ Item: undefined }),
        };
        const handler = createHandler({ dynamodb, tableName: 'test-table' });

        const result = await handler({
            pathParameters: { id: 'missing' },
            requestContext: {
                authorizer: { claims: { sub: 'user-1' } },
            },
        });

        expect(result.statusCode).to.equal(404);
        expect(JSON.parse(result.body)).to.include({
            success: false,
            message: 'Task missing not found',
            data: null,
        });
    });

    it('does not return a task owned by another user', async () => {
        const dynamodb = {
            send: async () => ({
                Item: { id: 'task-1', createdBy: 'user-2' },
            }),
        };
        const handler = createHandler({ dynamodb, tableName: 'test-table' });

        const result = await handler({
            pathParameters: { id: 'task-1' },
            requestContext: {
                authorizer: { claims: { sub: 'user-1' } },
            },
        });

        expect(result.statusCode).to.equal(404);
    });

    it('returns 401 when the user is missing', async () => {
        const handler = createHandler({
            dynamodb: { send: async () => ({ Items: [] }) },
            tableName: 'test-table',
        });

        const result = await handler({
            pathParameters: null,
            queryStringParameters: {},
        });

        expect(result.statusCode).to.equal(401);
    });

    it('returns 500 for DynamoDB failures', async () => {
        const dynamodb = {
            send: async () => {
                throw new Error('DynamoDB unavailable');
            },
        };
        const handler = createHandler({ dynamodb, tableName: 'test-table' });

        const result = await handler({
            pathParameters: null,
            requestContext: {
                authorizer: { claims: { sub: 'user-1' } },
            },
        });

        expect(result.statusCode).to.equal(500);
        expect(JSON.parse(result.body)).to.include({
            success: false,
            message: 'Internal server error',
            data: null,
        });
    });
});
