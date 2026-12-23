/*
 * Copyright 2026, Salesforce, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { expect } from 'chai';
import { Connection, SfError, SfProject } from '@salesforce/core';
import { instantiateContext, restoreContext, stubContext, MockTestOrgData } from '@salesforce/core/testSetup';
import { Duration } from '@salesforce/kit';
import { PackageBundleInstall } from '../../src/package/packageBundleInstall';
import { BundleInstallByExternalIdOptions, BundleInstallOptions, BundleSObjects } from '../../src/interfaces';

const EXTERNAL_ID = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';

// The REST error for creating fields that the org doesn't accept on insert.
const FIELDS_NOT_INSERTABLE = {
  name: 'INVALID_FIELD_FOR_INSERT_UPDATE',
  message:
    'Unable to create/update fields: PackageBundleVersionId, DevelopmentOrganization. Please check the security settings of this field and verify that it is read/write for your profile or permission set.',
};

describe('PackageBundleInstall.installBundle', () => {
  const testContext = instantiateContext();
  const testOrg = new MockTestOrgData();
  let connection: Connection;

  beforeEach(async () => {
    stubContext(testContext);
    connection = await testOrg.getConnection();
    connection.setApiVersion('69.0');
  });

  afterEach(() => {
    restoreContext(testContext);
  });

  // Makes create() reject the way jsforce does for a REST error: the error's name is the server's errorCode.
  const rejectCreate = ({ name, message }: { name: string; message: string }): void => {
    Object.assign(connection.tooling, {
      sobject: () => ({ create: () => Promise.reject(Object.assign(new Error(message), { name })) }),
    });
  };

  describe('install bundle', () => {
    it('should install bundle without wait flag (immediate success)', async () => {
      // Mock the connection for immediate success without polling
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: () =>
            Promise.resolve({
              success: true,
              id: '08c000000000000',
            }),
        }),
      });

      // Mock autoFetchQuery for getInstallStatus
      Object.assign(connection, {
        autoFetchQuery: () =>
          Promise.resolve({
            records: [
              {
                Id: '08c000000000000',
                InstallStatus: BundleSObjects.PkgBundleVersionInstallReqStatus.queued,
                PackageBundleVersionId: '05i000000000001',
                DevelopmentOrganization: '00D000000000000',
                ValidationError: '',
                CreatedDate: '2025-01-01T00:00:00.000Z',
                CreatedById: '005000000000000',
                Error: [],
              },
            ],
          }),
      });

      const options: BundleInstallByExternalIdOptions = {
        ExternalId: EXTERNAL_ID,
      };

      const result = await PackageBundleInstall.installBundle(connection, options);

      expect(result).to.have.property('Id', '08c000000000000');
      expect(result).to.have.property('InstallStatus', BundleSObjects.PkgBundleVersionInstallReqStatus.queued);
      expect(result).to.have.property('PackageBundleVersionId', '05i000000000001');
      expect(result).to.have.property('DevelopmentOrganization', '00D000000000000');
    });

    it('should install bundle with wait flag and polling success', async () => {
      // Mock the connection for polling scenario with wait flag
      let callCount = 0;
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: () =>
            Promise.resolve({
              success: true,
              id: '08c000000000000',
            }),
        }),
      });
      Object.assign(connection, {
        autoFetchQuery: () => {
          callCount++;
          if (callCount === 1) {
            return Promise.resolve({
              records: [
                {
                  Id: '08c000000000000',
                  InstallStatus: BundleSObjects.PkgBundleVersionInstallReqStatus.queued,
                  PackageBundleVersionId: '05i000000000001',
                  DevelopmentOrganization: '00D000000000000',
                  ValidationError: '',
                  CreatedDate: new Date().toISOString(),
                  CreatedById: 'testUser',
                  Error: [],
                },
              ],
            });
          } else {
            return Promise.resolve({
              records: [
                {
                  Id: '08c000000000000',
                  InstallStatus: BundleSObjects.PkgBundleVersionInstallReqStatus.success,
                  PackageBundleVersionId: '05i000000000001',
                  DevelopmentOrganization: '00D000000000000',
                  ValidationError: '',
                  CreatedDate: new Date().toISOString(),
                  CreatedById: 'testUser',
                  Error: [],
                },
              ],
            });
          }
        },
      });

      const options: BundleInstallByExternalIdOptions = {
        ExternalId: EXTERNAL_ID,
        polling: {
          timeout: Duration.seconds(5),
          frequency: Duration.seconds(1),
        },
      };

      const result = await PackageBundleInstall.installBundle(connection, options);

      expect(result).to.have.property('Id', '08c000000000000');
      expect(result).to.have.property('InstallStatus', BundleSObjects.PkgBundleVersionInstallReqStatus.success);
      expect(callCount).to.be.greaterThan(1); // Should have polled multiple times
    });

    it('should install bundle with wait flag and immediate success (no polling needed)', async () => {
      // Mock the connection for immediate success even with polling enabled
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: () =>
            Promise.resolve({
              success: true,
              id: '08c000000000000',
            }),
        }),
      });
      Object.assign(connection, {
        autoFetchQuery: () =>
          Promise.resolve({
            records: [
              {
                Id: '08c000000000000',
                InstallStatus: BundleSObjects.PkgBundleVersionInstallReqStatus.success,
                PackageBundleVersionID: '05i000000000001',
                DevelopmentOrganization: '00D000000000000',
                ValidationError: '',
                CreatedDate: new Date().toISOString(),
                CreatedById: 'testUser',
                Error: [],
              },
            ],
          }),
      });

      const options: BundleInstallByExternalIdOptions = {
        ExternalId: EXTERNAL_ID,
        polling: {
          timeout: Duration.seconds(5),
          frequency: Duration.seconds(1),
        },
      };

      const result = await PackageBundleInstall.installBundle(connection, options);

      expect(result).to.have.property('Id', '08c000000000000');
      expect(result).to.have.property('InstallStatus', BundleSObjects.PkgBundleVersionInstallReqStatus.success);
    });

    it('should handle polling timeout with wait flag', async () => {
      // Mock the connection to always return queued status (causing timeout)
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: () =>
            Promise.resolve({
              success: true,
              id: '08c000000000000',
            }),
        }),
      });
      Object.assign(connection, {
        autoFetchQuery: () =>
          Promise.resolve({
            records: [
              {
                Id: '08c000000000000',
                InstallStatus: BundleSObjects.PkgBundleVersionInstallReqStatus.queued,
                PackageBundleVersionID: '05i000000000001',
                DevelopmentOrganization: '00D000000000000',
                ValidationError: '',
                CreatedDate: new Date().toISOString(),
                CreatedById: 'testUser',
                Error: [],
              },
            ],
          }),
      });

      const options: BundleInstallByExternalIdOptions = {
        ExternalId: EXTERNAL_ID,
        polling: {
          timeout: Duration.seconds(2), // Short timeout to trigger timeout error
          frequency: Duration.seconds(1),
        },
      };

      try {
        await PackageBundleInstall.installBundle(connection, options);
        expect.fail('Expected timeout error was not thrown');
      } catch (err) {
        const error = err as Error;
        expect(error.message).to.include('Install request timed out');
      }
    });

    it('should handle polling error status with wait flag', async () => {
      // Mock the connection to return error status during polling
      // The polling should complete immediately when error status is returned
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: () =>
            Promise.resolve({
              success: true,
              id: '08c000000000000',
            }),
        }),
      });
      Object.assign(connection, {
        autoFetchQuery: () =>
          Promise.resolve({
            records: [
              {
                Id: '08c000000000000',
                InstallStatus: BundleSObjects.PkgBundleVersionInstallReqStatus.error,
                PackageBundleVersionID: '05i000000000001',
                DevelopmentOrganization: '00D000000000000',
                ValidationError: 'Test validation error',
                CreatedDate: new Date().toISOString(),
                CreatedById: 'testUser',
                Error: [],
              },
            ],
          }),
      });

      const options: BundleInstallByExternalIdOptions = {
        ExternalId: EXTERNAL_ID,
        polling: {
          timeout: Duration.seconds(2),
          frequency: Duration.seconds(1),
        },
      };

      const result = await PackageBundleInstall.installBundle(connection, options);

      // Error status should complete polling immediately and return the error result
      expect(result).to.have.property('Id', '08c000000000000');
      expect(result).to.have.property('InstallStatus', BundleSObjects.PkgBundleVersionInstallReqStatus.error);
      expect(result).to.have.property('ValidationError', 'Test validation error');
    });

    it('should handle create failure', async () => {
      // Mock the connection to fail during creation
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: () =>
            Promise.resolve({
              success: false,
              errors: ['Installation failed'],
            }),
        }),
      });

      const options: BundleInstallByExternalIdOptions = {
        ExternalId: EXTERNAL_ID,
      };

      try {
        await PackageBundleInstall.installBundle(connection, options);
        expect.fail('Expected error was not thrown');
      } catch (err) {
        const error = err as Error;
        expect(error.message).to.include('Failed to install package bundle');
      }
    });

    it('should handle create exception', async () => {
      // Mock the connection to throw an exception during creation
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: () => Promise.reject(new Error('Network error')),
        }),
      });

      const options: BundleInstallByExternalIdOptions = {
        ExternalId: EXTERNAL_ID,
      };

      try {
        await PackageBundleInstall.installBundle(connection, options);
        expect.fail('Expected error was not thrown');
      } catch (err) {
        const error = err as Error;
        expect(error.message).to.include('Network error');
      }
    });
  });

  describe('external ID', () => {
    // Every create() payload, so tests can assert exactly what reached the server.
    let payloads: unknown[];

    beforeEach(() => {
      payloads = [];
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: (payload: unknown) => {
            payloads.push(payload);
            return Promise.resolve({ success: true, id: '1Z5000000000001' });
          },
        }),
      });
      Object.assign(connection, {
        autoFetchQuery: () =>
          Promise.resolve({
            records: [
              {
                Id: '1Z5000000000001',
                InstallStatus: BundleSObjects.PkgBundleVersionInstallReqStatus.queued,
                PackageBundleVersionId: '1Q8000000000001',
                DevelopmentOrganization: null,
                ExternalId: EXTERNAL_ID,
                ValidationError: null,
                CreatedDate: '2027-01-15T00:00:00.000+0000',
                CreatedById: '005000000000001',
              },
            ],
          }),
      });
    });

    const installError = async (externalId: string): Promise<SfError> => {
      try {
        await PackageBundleInstall.installBundle(connection, { ExternalId: externalId });
      } catch (err) {
        return err as SfError;
      }
      return expect.fail('Expected installBundle to reject');
    };

    it('sends only ExternalId on create', async () => {
      await PackageBundleInstall.installBundle(connection, { ExternalId: EXTERNAL_ID });

      const expected: BundleSObjects.PkgBundleVersionInstallByExternalIdReq = {
        ExternalId: '1b4e28ba-2fa1-11d2-883f-0016d3cca427',
      };
      expect(payloads).to.deep.equal([expected]);
    });

    it('rejects API version below 69.0', async () => {
      connection.setApiVersion('68.0');

      const error = await installError(EXTERNAL_ID);

      expect(error.message).to.equal('Package bundle install requires API version 69.0 or later.');
      expect(payloads).to.deep.equal([]);
    });

    describe('rejects an external ID that is not a UUID', () => {
      const notUuids: Array<[string, string]> = [
        ['a bundle alias', 'MyPkgBundle@0.1'],
        ['a package bundle version ID', '1Q8000000000001234'],
        ['a UUID without hyphens', '1b4e28ba2fa111d2883f0016d3cca427'],
        ['an empty string', ''],
      ];

      for (const [label, externalId] of notUuids) {
        it(label, async () => {
          const error = await installError(externalId);

          expect(error.message).to.include('is invalid. It must be a UUID');
          expect(payloads).to.deep.equal([]);
        });
      }
    });

    it('accepts an uppercase UUID', async () => {
      await PackageBundleInstall.installBundle(connection, { ExternalId: '1B4E28BA-2FA1-11D2-883F-0016D3CCA427' });

      expect(payloads).to.deep.equal([{ ExternalId: '1B4E28BA-2FA1-11D2-883F-0016D3CCA427' }]);
    });

    it('adds no external ID hint when an install by external ID fails', async () => {
      rejectCreate({ ...FIELDS_NOT_INSERTABLE, message: 'Unable to create/update fields: ExternalId.' });

      const error = await installError(EXTERNAL_ID);

      expect(error.message).to.equal('Unable to create/update fields: ExternalId.');
      expect(error.actions).to.equal(undefined);
    });
  });

  describe('deprecated (connection, project, options) form', () => {
    // plugin-packaging 3.1 calls installBundle this way, and its fresh installs get the newest 5.x of this library.
    const DEV_ORG_ID = '00D000000000001AAA';
    let project: SfProject;
    let payloads: unknown[];
    let statuses: BundleSObjects.PkgBundleVersionInstallReqStatus[];

    beforeEach(async () => {
      testContext.inProject(true);
      project = await SfProject.resolve();
      project.getSfProjectJson().set('packageBundleAliases', { 'MyBundle@1.0': '1Q8000000000001AAA' });

      payloads = [];
      statuses = [BundleSObjects.PkgBundleVersionInstallReqStatus.queued];
      Object.assign(connection.tooling, {
        sobject: () => ({
          create: (payload: unknown) => {
            payloads.push(payload);
            return Promise.resolve({ success: true, id: '1Z5000000000001' });
          },
        }),
      });
      Object.assign(connection, {
        autoFetchQuery: () =>
          Promise.resolve({
            records: [
              {
                Id: '1Z5000000000001',
                InstallStatus: statuses.shift() ?? BundleSObjects.PkgBundleVersionInstallReqStatus.success,
                PackageBundleVersionId: '1Q8000000000001AAA',
                DevelopmentOrganization: DEV_ORG_ID,
                ValidationError: '',
                CreatedDate: '2026-01-15T00:00:00.000+0000',
                CreatedById: '005000000000001',
              },
            ],
          }),
      });
    });

    // Builds the options and the call the way plugin-packaging 3.1 does.
    const installByVersion = (
      PackageBundleVersion: string,
      polling?: { timeout: Duration; frequency: Duration }
    ): Promise<BundleSObjects.PkgBundleVersionInstallReqResult> => {
      const options: BundleInstallOptions = {
        connection,
        project,
        PackageBundleVersion,
        DevelopmentOrganization: DEV_ORG_ID,
      };
      return PackageBundleInstall.installBundle(connection, project, {
        ...options,
        ...(polling ? { polling } : undefined),
      });
    };

    it('sends the bundle version ID and development org', async () => {
      await installByVersion('1Q8000000000002AAA');

      expect(payloads).to.deep.equal([
        { PackageBundleVersionId: '1Q8000000000002AAA', DevelopmentOrganization: DEV_ORG_ID },
      ]);
    });

    it('resolves a bundle version alias from the project', async () => {
      await installByVersion('MyBundle@1.0');

      expect(payloads).to.deep.equal([
        { PackageBundleVersionId: '1Q8000000000001AAA', DevelopmentOrganization: DEV_ORG_ID },
      ]);
    });

    it('rejects an alias the project does not define', async () => {
      let error: Error | undefined;
      try {
        await installByVersion('Unknown@1.0');
      } catch (err) {
        error = err as Error;
      }

      expect(error?.message).to.equal('No package bundle version found with alias: Unknown@1.0');
      expect(payloads).to.deep.equal([]);
    });

    it('still installs below API version 69.0', async () => {
      connection.setApiVersion('68.0');

      await installByVersion('1Q8000000000002AAA');

      expect(payloads).to.deep.equal([
        { PackageBundleVersionId: '1Q8000000000002AAA', DevelopmentOrganization: DEV_ORG_ID },
      ]);
    });

    it('polls until the install finishes when polling is given', async () => {
      const result = await installByVersion('1Q8000000000002AAA', {
        timeout: Duration.seconds(5),
        frequency: Duration.seconds(1),
      });

      expect(result.InstallStatus).to.equal(BundleSObjects.PkgBundleVersionInstallReqStatus.success);
    });

    // 5.1 callers can use BundleInstallOptions as a parameter, return or property type, not only inline.
    it('accepts options typed as BundleInstallOptions', async () => {
      const install = (options: BundleInstallOptions): Promise<BundleSObjects.PkgBundleVersionInstallReqResult> =>
        PackageBundleInstall.installBundle(connection, options.project, options);

      await install({
        connection,
        project,
        PackageBundleVersion: '1Q8000000000002AAA',
        DevelopmentOrganization: DEV_ORG_ID,
      });

      const payload = payloads[0] as BundleSObjects.PkgBundleVersionInstallReq;
      expect(payload.PackageBundleVersionId).to.equal('1Q8000000000002AAA');
      expect(payload.DevelopmentOrganization).to.equal(DEV_ORG_ID);
    });

    describe('when create fails', () => {
      const installByVersionError = async (): Promise<SfError> => {
        try {
          await installByVersion('1Q8000000000002AAA');
        } catch (err) {
          return err as SfError;
        }
        return expect.fail('Expected installBundle to reject');
      };

      it('suggests installing by external ID when the org rejects the bundle version fields', async () => {
        rejectCreate(FIELDS_NOT_INSERTABLE);

        const error = await installByVersionError();

        expect(error.message).to.equal(FIELDS_NOT_INSERTABLE.message);
        expect(error.actions).to.deep.equal([
          'Install the bundle version by its external ID instead, with API version 69.0 or later. Orgs on newer releases reject installs by bundle version ID and development org. If you use Salesforce CLI, update it and run "sf package bundle install --external-id".',
        ]);
      });

      it('adds no hint to other errors', async () => {
        rejectCreate({ name: 'INVALID_CROSS_REFERENCE_KEY', message: 'invalid cross reference id' });

        const error = await installByVersionError();

        expect(error.message).to.equal('invalid cross reference id');
        expect(error.actions).to.equal(undefined);
      });
    });
  });
});
